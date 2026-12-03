#!/bin/zsh
# Scheduled tick (Mini launchd): cheap All+shorts tripwire, or a full proven scrape.
#
# :05 / :20 / :35 / :50 every hour.
# Offset +5 because videos are often posted on the hour; checking at :05
# usually sees them sooner than a :00 or :15 slot would.
#
# Full scrape (replaces the tripwire at that minute):
#   4:05am, 8:05am, 5:05pm, 8:05pm America/Los_Angeles
# Tripwire change -> same full scrape (publish_rumble_feed.sh).
# Tripwire fetch/parse failure -> log and skip (do not hammer Rumble).
#
# After every tick (unchanged, scrape, or error), fast-forward the main
# checkout and the intranet Website Update worktree to origin/main when it
# is safe: expected branch, clean tree, no rebase/merge, no publish lock.
# Never reset, merge-commit, or force. Failures are logged and ignored.
# Manual: ./rumble_feed_tick.sh --sync-checkouts
#
# Launchd will not start the next tick while this one is still running.
# Each step has a time limit. On expiry, append a stack sample to
# rumble-feed-stuck.log and stop the process group.
set -euo pipefail

SCRIPT_DIR="${0:A:h}"
cd "$SCRIPT_DIR"

SYNC_ONLY=0
if [[ "${1:-}" == "--sync-checkouts" ]]; then
  SYNC_ONLY=1
fi

# Tripwire normally finishes in a few seconds. fetch_html's own cap is 30s.
TRIPWIRE_LIMIT_SECS=60
# Recent full scrapes finished in about 2 minutes. Pillow adds image downloads.
SCRAPE_LIMIT_SECS=900
# Fetch + fast-forward of the two persistent checkouts.
CHECKOUT_SYNC_LIMIT_SECS=60
STUCK_LOG="${RUMBLE_FEED_STUCK_LOG:-/Users/wmiadmin/Library/Logs/rumble-feed-stuck.log}"
THISMAC_ENV="${THISMAC_ENV:-$HOME/dev/thismac.env}"
LOCK_DIR="$SCRIPT_DIR/.publish.lock"

log() {
  print -r -- "[$(date '+%Y-%m-%d %H:%M:%S')] $*"
}

# Run a command in its own process group. Return the command's status, or 124
# if it is still running after `secs`. On 124, sample the stuck Python (or the
# leader) before stopping the group so publish_rumble_feed.sh can run its
# EXIT trap (worktree + lock) on TERM.
# perl setpgrp, not zsh MONITOR: launchd has no terminal, and MONITOR cannot
# be turned on there. The perl process execs the command, so the pid we track
# is the command itself.
run_bounded() {
  local secs="$1"
  local label="$2"
  shift 2
  /usr/bin/perl -e 'setpgrp(0, 0); exec @ARGV or die "exec: $!\n"' -- "$@" &
  local pid=$!
  local waited=0
  while kill -0 "$pid" 2>/dev/null; do
    if (( waited >= secs )); then
      log "Time limit hit ($label, ${secs}s, pid $pid). Stopping it so the next tick can run. Stack sample: $STUCK_LOG"
      note_stuck_stack "$pid" "$label"
      stop_process_group "$pid"
      wait "$pid" 2>/dev/null || true
      return 124
    fi
    sleep 1
    waited=$((waited + 1))
  done
  wait "$pid"
}

note_stuck_stack() {
  setopt LOCAL_OPTIONS NO_XTRACE
  local root="$1"
  local label="$2"
  local -a pile
  pile=("$root")
  local i=1
  while (( i <= ${#pile} )); do
    local cur="${pile[i]}"
    i=$((i + 1))
    local kids k
    kids="$(pgrep -P "$cur" 2>/dev/null || true)"
    for k in ${(f)kids}; do
      [[ -n "$k" ]] || continue
      pile+=("$k")
    done
  done
  local target="$root"
  local p cmd seen=""
  for p in "${pile[@]}"; do
    cmd="$(ps -o command= -p "$p" 2>/dev/null || true)"
    if [[ "$cmd" == *[Pp]ython* ]]; then
      target="$p"
      seen="$cmd"
    fi
  done
  if [[ -z "$seen" ]]; then
    seen="$(ps -o command= -p "$target" 2>/dev/null || true)"
  fi
  {
    print -r -- ""
    print -r -- "===== $(date '+%Y-%m-%d %H:%M:%S') $label pid $target ====="
    print -r -- "$seen"
    sample "$target" 1 2>&1 | awk '
      /Call graph:/ { show = 1 }
      /Binary Images:/ { show = 0 }
      show { print }
    '
  } >> "$STUCK_LOG" || true
}

stop_process_group() {
  local pid="$1"
  local pgid my_pgid
  pgid="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
  my_pgid="$(ps -o pgid= -p $$ 2>/dev/null | tr -d ' ' || true)"
  if [[ -n "$pgid" && "$pgid" != "$my_pgid" ]]; then
    kill -TERM -- -"$pgid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  else
    kill -TERM "$pid" 2>/dev/null || true
  fi
  local grace=0
  while kill -0 "$pid" 2>/dev/null && (( grace < 10 )); do
    sleep 1
    grace=$((grace + 1))
  done
  if kill -0 "$pid" 2>/dev/null; then
    if [[ -n "$pgid" && "$pgid" != "$my_pgid" ]]; then
      kill -KILL -- -"$pgid" 2>/dev/null || true
    fi
    kill -KILL "$pid" 2>/dev/null || true
  fi
}

thismac_key() {
  local key="$1" line
  [[ -f "$THISMAC_ENV" ]] || return 0
  line="$(grep -E "^${key}=" "$THISMAC_ENV" | tail -1 || true)"
  print -r -- "${line#*=}"
}

intranet_checkout_path() {
  local p
  p="${INTRANET_RUMBLE_WORKTREE:-}"
  if [[ -z "$p" ]]; then
    p="$(thismac_key INTRANET_RUMBLE_WORKTREE)"
  fi
  if [[ -z "$p" ]]; then
    p="${SCRIPT_DIR:h}/rumble-WMI-videos-intranet"
  fi
  print -r -- "$p"
}

publish_lock_held() {
  [[ -d "$LOCK_DIR" ]] || return 1
  local oldpid
  oldpid="$(cat "$LOCK_DIR/pid" 2>/dev/null || true)"
  if [[ -n "$oldpid" ]] && kill -0 "$oldpid" 2>/dev/null; then
    return 0
  fi
  return 1
}

checkout_busy() {
  local repo="$1"
  local gd
  gd="$(git -C "$repo" rev-parse --git-dir 2>/dev/null)" || return 0
  [[ -e "$gd/MERGE_HEAD" || -e "$gd/REBASE_HEAD" || -d "$gd/rebase-merge" || -d "$gd/rebase-apply" || -e "$gd/CHERRY_PICK_HEAD" || -e "$gd/REVERT_HEAD" ]]
}

# Fast-forward one persistent checkout to origin/main when safe.
# kind is "main" (must be on main) or "intranet" (must be on intranet-draft-*).
sync_one_checkout() {
  local repo="$1"
  local kind="$2"
  local label="$3"
  local br porcelain ahead behind

  if [[ ! -e "$repo/.git" ]]; then
    log "Checkout sync skipped ($label): folder missing."
    return 0
  fi
  if ! git -C "$repo" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    log "Checkout sync skipped ($label): not a git checkout."
    return 0
  fi

  br="$(git -C "$repo" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
  if [[ "$kind" == "main" ]]; then
    if [[ "$br" != "main" ]]; then
      log "Checkout sync skipped ($label): on ${br:-unknown}, not main."
      return 0
    fi
  else
    if [[ ! "$br" =~ ^intranet-draft-[A-Za-z0-9_-]+$ ]]; then
      log "Checkout sync skipped ($label): on ${br:-unknown}, not an intranet-draft branch."
      return 0
    fi
  fi

  if checkout_busy "$repo"; then
    log "Checkout sync skipped ($label): merge or rebase in progress."
    return 0
  fi

  porcelain="$(git -C "$repo" status --porcelain 2>/dev/null || print -r -- "?")"
  if [[ -n "$porcelain" ]]; then
    log "Checkout sync skipped ($label): working tree is not clean."
    return 0
  fi

  ahead="$(git -C "$repo" rev-list --count origin/main..HEAD 2>/dev/null || true)"
  if [[ -z "$ahead" ]]; then
    log "Checkout sync skipped ($label): could not compare to origin/main."
    return 0
  fi
  if [[ "$ahead" != "0" ]]; then
    log "Checkout sync skipped ($label): $ahead local commit(s) not on origin/main."
    return 0
  fi

  behind="$(git -C "$repo" rev-list --count HEAD..origin/main 2>/dev/null || true)"
  if [[ "${behind:-0}" == "0" ]]; then
    return 0
  fi

  if git -C "$repo" merge --ff-only --quiet origin/main; then
    log "Checkout sync: $label fast-forwarded to origin/main (${behind} commit(s))."
  else
    log "Checkout sync skipped ($label): fast-forward failed."
  fi
  return 0
}

delete_stale_intranet_drafts() {
  local intra current b
  local -a branches deleted
  deleted=()
  intra="$(intranet_checkout_path)"
  current=""
  if git -C "$intra" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    current="$(git -C "$intra" rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
  fi
  branches=("${(@f)$(git -C "$SCRIPT_DIR" branch --format='%(refname:short)' --list 'intranet-draft-*' 2>/dev/null)}")
  for b in "${branches[@]}"; do
    [[ -n "$b" ]] || continue
    [[ "$b" == "$current" ]] && continue
    if git -C "$SCRIPT_DIR" branch -d "$b" >/dev/null 2>&1; then
      deleted+=("$b")
    fi
  done
  if (( ${#deleted} > 0 )); then
    log "Checkout sync: deleted stale merged branch(es): ${deleted[*]}"
  fi
  return 0
}

sync_persistent_checkouts() {
  setopt LOCAL_OPTIONS
  set +e
  if publish_lock_held; then
    log "Checkout sync skipped: publish lock is held."
    return 0
  fi
  if ! git -C "$SCRIPT_DIR" fetch origin >/dev/null 2>&1; then
    log "Checkout sync skipped: git fetch failed."
    return 0
  fi
  sync_one_checkout "$SCRIPT_DIR" main "main checkout"
  sync_one_checkout "$(intranet_checkout_path)" intranet "intranet worktree"
  delete_stale_intranet_drafts
  return 0
}

run_checkout_sync_bounded() {
  local rc
  run_bounded "$CHECKOUT_SYNC_LIMIT_SECS" "checkout sync" /bin/zsh "$SCRIPT_DIR/rumble_feed_tick.sh" --sync-checkouts
  rc=$?
  if [[ $rc -eq 124 ]]; then
    log "Checkout sync stopped on time limit."
  elif [[ $rc -ne 0 ]]; then
    log "Checkout sync skipped: exited $rc."
  fi
  return 0
}

FULL_SLOTS=(
  04:05
  08:05
  17:05
  20:05
)

now="$(TZ=America/Los_Angeles date +%H:%M)"

is_full_slot() {
  local slot
  for slot in "${FULL_SLOTS[@]}"; do
    if [[ "$now" == "$slot" ]]; then
      return 0
    fi
  done
  return 1
}

run_full() {
  local why="$1"
  local pending="$SCRIPT_DIR/.rumble-tripwire-state.pending"
  log "Full scrape ($why)"
  # A scheduled slot has no tripwire check in front of it. Snapshot the listing
  # now. A tripwire-triggered run already wrote that pending file.
  if [[ "$why" == scheduled* ]]; then
    rm -f "$pending"
    if ! run_bounded "$TRIPWIRE_LIMIT_SECS" "tripwire snapshot" python3 "$SCRIPT_DIR/rumble_tripwire.py" --snapshot; then
      log "Tripwire snapshot failed. Scraping, and leaving tripwire state unsaved."
    fi
  fi
  set +e
  run_bounded "$SCRAPE_LIMIT_SECS" "full scrape" "$SCRIPT_DIR/publish_rumble_feed.sh"
  local rc=$?
  set -e
  if [[ $rc -eq 75 ]]; then
    log "Full scrape skipped (lock held). Leaving tripwire state unsaved."
    rm -f "$pending"
    return 75
  fi
  if [[ $rc -eq 0 ]]; then
    set +e
    run_bounded "$TRIPWIRE_LIMIT_SECS" "tripwire save" python3 "$SCRIPT_DIR/rumble_tripwire.py" --save-if-matches
    local save_rc=$?
    set -e
    if [[ $save_rc -eq 3 ]]; then
      log "Listing changed during scrape. Tripwire state left unchanged so the next tick will scrape again."
    elif [[ $save_rc -ne 0 ]]; then
      log "Tripwire state save failed (exit $save_rc). Scrape already succeeded."
    fi
  else
    rm -f "$pending"
  fi
  return $rc
}

if [[ "$SYNC_ONLY" == 1 ]]; then
  sync_persistent_checkouts
  exit 0
fi

# Preserve the tick's exit status. In zsh an EXIT trap otherwise replaces it.
trap 'rc=$?; run_checkout_sync_bounded || true; exit $rc' EXIT

if is_full_slot; then
  run_full "scheduled $now"
  exit $?
fi

log "Tripwire check ($now)"
set +e
run_bounded "$TRIPWIRE_LIMIT_SECS" "tripwire" python3 "$SCRIPT_DIR/rumble_tripwire.py"
TW_RC=$?
set -e

if [[ $TW_RC -eq 0 ]]; then
  log "Tripwire unchanged"
  exit 0
fi
if [[ $TW_RC -eq 1 ]]; then
  run_full "tripwire changed"
  exit $?
fi
if [[ $TW_RC -eq 124 ]]; then
  log "Tripwire stopped on time limit. Skipping full scrape."
  exit 124
fi

log "Tripwire error (exit $TW_RC). Skipping full scrape."
exit $TW_RC
