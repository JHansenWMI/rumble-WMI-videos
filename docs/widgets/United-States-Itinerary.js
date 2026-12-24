/**
 * United States Itinerary — render docs/united-states-itinerary.json
 * Loaded from CMS via:
 *   <script src="https://jhansenwmi.github.io/rumble-WMI-videos/widgets/United-States-Itinerary.js"></script>
 *
 * Mount (in CMS shell / page body):
 *   <div id="content"
 *        data-itinerary="https://jhansenwmi.github.io/rumble-WMI-videos/united-states-itinerary.json"></div>
 *
 * Year rows: click anywhere to expand/collapse. The two most recent years
 * default expanded; older years default collapsed.
 */
(function () {
  var DEFAULT_DATA =
    "https://jhansenwmi.github.io/rumble-WMI-videos/united-states-itinerary.json";
  var OPEN_YEAR_COUNT = 2;
  var CSS_VERSION = "20260903c";
  var CSS_ID = "wmi-united-states-itinerary-css";
  var BODY_TD_STYLE = "min-width:0";

  function currentScriptSrc() {
    if (document.currentScript && document.currentScript.src) {
      return document.currentScript.src;
    }
    var scripts = document.getElementsByTagName("script");
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].src || "";
      if (src.indexOf("United-States-Itinerary.js") >= 0) return src;
    }
    return "";
  }

  /* CMS paste puts <link> inside #content; render() innerHTML would unload it. */
  function ensureStylesheet() {
    if (document.getElementById(CSS_ID)) return;
    var src = currentScriptSrc();
    var href = src
      ? src.replace(
          /United-States-Itinerary\.js(\?.*)?$/,
          "United-States-Itinerary.css?v=" + CSS_VERSION
        )
      : "https://jhansenwmi.github.io/rumble-WMI-videos/widgets/United-States-Itinerary.css?v=" +
        CSS_VERSION;
    var link = document.createElement("link");
    link.id = CSS_ID;
    link.rel = "stylesheet";
    link.href = href;
    (document.head || document.documentElement).appendChild(link);
  }

  ensureStylesheet();

  function dataUrl(container) {
    return (
      (container && container.getAttribute("data-itinerary")) || ""
    ).trim() || DEFAULT_DATA;
  }

  function findMount() {
    var el = document.getElementById("content");
    if (el) return el;
    return document.querySelector("[data-itinerary]");
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (m) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[m];
    });
  }

  function collectYears(events) {
    var years = [];
    var seen = {};
    for (var i = 0; i < events.length; i++) {
      var y = events[i].year;
      if (y == null || y === "") continue;
      var key = String(y);
      if (!seen[key]) {
        seen[key] = true;
        years.push(Number(y));
      }
    }
    return years;
  }

  /** Two most recent calendar years present in the data (changes as years roll). */
  function defaultOpenYears(years) {
    var sorted = years.slice().sort(function (a, b) {
      return b - a;
    });
    var open = {};
    for (var i = 0; i < sorted.length && i < OPEN_YEAR_COUNT; i++) {
      open[String(sorted[i])] = true;
    }
    return open;
  }

  function eventBodyHtml(ev) {
    if (ev.body_html) return ev.body_html;
    var parts = [];
    if (ev.flyer) {
      parts.push(
        '<img class="wmi-itinerary-flyer" src="' +
          escapeHtml(ev.flyer) +
          '" alt="' +
          escapeHtml(ev.flyer_alt || "") +
          '" style="width:200px;height:auto;" />'
      );
    }
    if (ev.place) {
      parts.push("<strong>" + escapeHtml(ev.place) + "</strong>");
    }
    if (ev.date_text) {
      parts.push(escapeHtml(ev.date_text));
    }
    if (ev.event_name) {
      parts.push(escapeHtml(ev.event_name));
    }
    if (ev.time_text) {
      parts.push(escapeHtml(ev.time_text));
    }
    if (ev.speakers && ev.speakers.length) {
      var verb = String(ev.speaker_verb || "speaking").toLowerCase();
      if (verb === "ministering" || verb === "minister") {
        parts.push(escapeHtml(ev.speakers.join(" & ")) + " ministering");
      } else {
        parts.push(escapeHtml(ev.speakers.join(", ")) + " - Speaking");
      }
    }
    if (ev.hosts && ev.hosts.length) {
      parts.push("Host: " + escapeHtml(ev.hosts.join(", ")));
    }
    if (ev.venue) {
      parts.push(escapeHtml(ev.venue));
    }
    if (ev.address_lines && ev.address_lines.length) {
      parts.push(escapeHtml(ev.address_lines.join(", ")));
    }
    if (ev.body_lines && ev.body_lines.length) {
      parts.push(escapeHtml(ev.body_lines.join("\n")).replace(/\n/g, "<br />"));
    }
    return "<p>" + parts.join("<br />") + "</p>";
  }

  function setEventRowVisible(row, expanded) {
    // CMS theme CSS often forces tr { display: table-row }, which overrides
    // the HTML hidden attribute. Set display with !important instead.
    if (expanded) {
      row.style.removeProperty("display");
      row.removeAttribute("hidden");
      row.classList.remove("is-year-collapsed");
    } else {
      row.style.setProperty("display", "none", "important");
      row.setAttribute("hidden", "hidden");
      row.classList.add("is-year-collapsed");
    }
  }

  function setYearExpanded(table, year, expanded) {
    var yearKey = String(year);
    var header = table.querySelector(
      'tr.wmi-itinerary-year[data-year="' + yearKey + '"]'
    );
    if (!header) return;
    header.setAttribute("aria-expanded", expanded ? "true" : "false");
    header.classList.toggle("is-collapsed", !expanded);
    var indicator = header.querySelector(".wmi-itinerary-year-indicator");
    if (indicator) {
      indicator.textContent = expanded ? "\u25BE" : "\u25B8"; // ▾ ▸
      indicator.setAttribute(
        "aria-label",
        expanded ? "Collapse year" : "Expand year"
      );
    }

    // Hide/show event rows until the next year header (DOM order = year sections).
    var row = header.nextElementSibling;
    while (row) {
      if (
        row.classList &&
        row.classList.contains("wmi-itinerary-year")
      ) {
        break;
      }
      if (
        row.classList &&
        row.classList.contains("wmi-itinerary-event")
      ) {
        setEventRowVisible(row, expanded);
      } else if (row.tagName === "TR" || (row.tagName && row.tagName.toLowerCase() === "tr")) {
        // Fallback if class names were stripped by CMS HTML filter
        setEventRowVisible(row, expanded);
      }
      row = row.nextElementSibling;
    }
  }

  function toggleYear(table, year) {
    var header = table.querySelector(
      'tr.wmi-itinerary-year[data-year="' + String(year) + '"]'
    );
    if (!header) return;
    var expanded = header.getAttribute("aria-expanded") === "true";
    setYearExpanded(table, year, !expanded);
  }

  function isEventPosterImage(img) {
    if (!img || !img.tagName || img.tagName.toLowerCase() !== "img") {
      return false;
    }
    if (img.classList && img.classList.contains("wmi-itinerary-flag")) {
      return false;
    }
    var src = (img.getAttribute("src") || "").toLowerCase();
    if (
      src.indexOf("country-flags") >= 0 ||
      src.indexOf("state-flags") >= 0 ||
      src.indexOf("userfiles/flags") >= 0 ||
      // bare /Flags/ CMS path (not Flyer-jpegs)
      src.indexOf("/flags/") >= 0
    ) {
      return false;
    }
    // Explicit flyer markers
    if (
      (img.classList &&
        (img.classList.contains("wmi-itinerary-flyer") ||
          img.classList.contains("wmi-itinerary-poster-thumb"))) ||
      src.indexOf("flyer") >= 0 ||
      src.indexOf("itinerary-assets/") >= 0
    ) {
      // itinerary-assets includes flags subfolders — already excluded above
      if (src.indexOf("/flags/") < 0 && src.indexOf("country-flags") < 0 && src.indexOf("state-flags") < 0) {
        return true;
      }
    }
    var cell = img.closest ? img.closest("td") : null;
    // First column is the flag cell
    if (cell && typeof cell.cellIndex === "number" && cell.cellIndex === 0) {
      return false;
    }
    var row = img.closest ? img.closest("tr.wmi-itinerary-event") : null;
    return !!row;
  }

  var posterLightboxOpenedAt = 0;

  function ensurePosterLightbox() {
    var box = document.getElementById("wmi-poster-lightbox");
    if (box) return box;
    box = document.createElement("div");
    box.id = "wmi-poster-lightbox";
    box.className = "wmi-poster-lightbox";
    box.setAttribute("aria-hidden", "true");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Event poster");
    box.innerHTML =
      '<img class="wmi-poster-lightbox-img" alt="Event poster" src="" />' +
      '<p class="wmi-poster-lightbox-hint">Click anywhere to close</p>';
    // Prefer <html> so CMS body transforms / overflow are less likely to trap fixed pos
    (document.documentElement || document.body).appendChild(box);

    function closeLightbox(e) {
      // Ignore the same gesture that opened the lightbox (CMS + capture quirks)
      if (Date.now() - posterLightboxOpenedAt < 450) return;
      if (e) {
        try {
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        } catch (err) {}
      }
      box.classList.remove("is-open");
      box.setAttribute("aria-hidden", "true");
      box.style.display = "none";
      var img = box.querySelector(".wmi-poster-lightbox-img");
      if (img) img.removeAttribute("src");
      document.documentElement.classList.remove("wmi-poster-lightbox-open");
      if (document.body) {
        document.body.classList.remove("wmi-poster-lightbox-open");
      }
    }

    // Capture phase so CMS bubble handlers cannot swallow the close click
    box.addEventListener(
      "click",
      function (e) {
        closeLightbox(e);
      },
      true
    );
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && box.classList.contains("is-open")) {
        closeLightbox(e);
      }
    });
    box._wmiClose = closeLightbox;
    return box;
  }

  function lightboxViewportSize() {
    // Prefer visualViewport on mobile (accounts for browser chrome)
    var vv = window.visualViewport;
    var w = (vv && vv.width) || window.innerWidth || document.documentElement.clientWidth || 320;
    var h = (vv && vv.height) || window.innerHeight || document.documentElement.clientHeight || 480;
    return { w: w, h: h };
  }

  function fitLightboxImage(img) {
    if (!img) return;
    var vp = lightboxViewportSize();
    // Leave room for padding + “click to close” hint
    var maxW = Math.min(600, Math.max(120, vp.w - 24));
    var maxH = Math.max(120, vp.h - 72);
    var nw = img.naturalWidth || maxW;
    var nh = img.naturalHeight || maxH;
    if (!nw || !nh) {
      img.style.cssText =
        "display:block;width:auto;height:auto;" +
        "max-width:" + maxW + "px;max-height:" + maxH + "px;" +
        "object-fit:contain;pointer-events:none;";
      return;
    }
    var scale = Math.min(maxW / nw, maxH / nh, 1);
    var w = Math.max(1, Math.floor(nw * scale));
    var h = Math.max(1, Math.floor(nh * scale));
    img.removeAttribute("width");
    img.removeAttribute("height");
    img.style.cssText =
      "display:block;width:" +
      w +
      "px;height:" +
      h +
      "px;max-width:" +
      maxW +
      "px;max-height:" +
      maxH +
      "px;object-fit:contain;pointer-events:none;" +
      "border-radius:4px;box-shadow:0 12px 40px rgba(0,0,0,0.45);background:#111;";
  }

  function openPosterLightbox(src, alt) {
    if (!src) return;
    var box = ensurePosterLightbox();
    var img = box.querySelector(".wmi-poster-lightbox-img");
    if (img) {
      img.onload = function () {
        fitLightboxImage(img);
      };
      // Reset any previous forced size before load
      img.removeAttribute("width");
      img.removeAttribute("height");
      img.style.cssText =
        "display:block;width:auto;height:auto;max-width:min(600px,calc(100vw - 24px));" +
        "max-height:calc(100svh - 72px);object-fit:contain;pointer-events:none;";
      img.alt = alt || "Event poster";
      img.src = src;
      // Cached images may not fire onload
      if (img.complete && img.naturalWidth) {
        fitLightboxImage(img);
      }
    }
    posterLightboxOpenedAt = Date.now();
    box.classList.add("is-open");
    box.setAttribute("aria-hidden", "false");
    // Inline styles beat aggressive CMS CSS; overflow auto is a safety net
    box.style.cssText =
      "position:fixed;inset:0;top:0;left:0;right:0;bottom:0;" +
      "z-index:2147483646;display:flex;flex-direction:column;" +
      "align-items:center;justify-content:center;gap:10px;padding:12px;" +
      "box-sizing:border-box;background:rgba(12,14,16,0.84);cursor:zoom-out;" +
      "overflow:auto;-webkit-overflow-scrolling:touch;";
    document.documentElement.classList.add("wmi-poster-lightbox-open");
    if (document.body) {
      document.body.classList.add("wmi-poster-lightbox-open");
    }
    // Re-fit if the mobile browser chrome shows/hides
    if (!box._wmiResizeBound) {
      box._wmiResizeBound = true;
      var refit = function () {
        if (!box.classList.contains("is-open")) return;
        var im = box.querySelector(".wmi-poster-lightbox-img");
        if (im && im.naturalWidth) fitLightboxImage(im);
      };
      window.addEventListener("resize", refit);
      if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", refit);
      }
    }
  }

  function onPosterActivate(e, img) {
    if (!img || !isEventPosterImage(img)) return false;
    try {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    } catch (err) {}
    openPosterLightbox(
      img.currentSrc || img.src || img.getAttribute("src"),
      img.getAttribute("alt") || "Event poster"
    );
    return true;
  }

  function wireYearToggles(container) {
    var table = container.querySelector("table.wmi-itinerary-table");
    if (!table) return;
    // Year collapse still uses bubble on table
    table.addEventListener("click", function (e) {
      var row = e.target.closest
        ? e.target.closest("tr.wmi-itinerary-year")
        : null;
      if (!row || !table.contains(row)) return;
      // Ignore if this click was on a poster (handled in capture)
      var img = e.target.closest ? e.target.closest("img") : null;
      if (img && isEventPosterImage(img)) return;
      e.preventDefault();
      toggleYear(table, row.getAttribute("data-year"));
    });
    table.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var row = e.target.closest
        ? e.target.closest("tr.wmi-itinerary-year")
        : null;
      if (!row || !table.contains(row)) return;
      e.preventDefault();
      toggleYear(table, row.getAttribute("data-year"));
    });
  }

  function wirePosterLightbox(container) {
    // 1) Direct handlers on each poster (most reliable vs CMS interceptors)
    var rows = container.querySelectorAll("tr.wmi-itinerary-event");
    for (var r = 0; r < rows.length; r++) {
      var cells = rows[r].cells || rows[r].querySelectorAll("td");
      var bodyCell =
        cells && cells.length > 1
          ? cells[1]
          : rows[r].querySelector("td:last-child");
      if (!bodyCell) continue;
      var imgs = bodyCell.getElementsByTagName("img");
      for (var i = 0; i < imgs.length; i++) {
        (function (img) {
          if (!isEventPosterImage(img)) return;
          img.classList.add("wmi-itinerary-poster-thumb");
          img.style.cursor = "zoom-in";
          if (!img.getAttribute("title")) {
            img.setAttribute("title", "Click to enlarge poster");
          }
          // Avoid double-binding if render is called again
          if (img.getAttribute("data-wmi-poster-bound") === "1") return;
          img.setAttribute("data-wmi-poster-bound", "1");
          function handler(e) {
            onPosterActivate(e, img);
          }
          // Capture-phase click only (avoid pointerup: can open then immediately close)
          img.addEventListener("click", handler, true);
        })(imgs[i]);
      }
    }

    // 2) Capture-phase backup on the mount (runs before most CMS bubble handlers)
    if (container.getAttribute("data-wmi-poster-capture") === "1") return;
    container.setAttribute("data-wmi-poster-capture", "1");
    container.addEventListener(
      "click",
      function (e) {
        var t = e.target;
        if (!t) return;
        var img =
          t.tagName && t.tagName.toLowerCase() === "img"
            ? t
            : t.closest
              ? t.closest("img")
              : null;
        if (!img || !container.contains(img)) return;
        onPosterActivate(e, img);
      },
      true
    );
  }

  /* ---------- Display order: newest first, by date and then by start time ----------
   * The page does not rely on the order of events in the JSON file. Events are
   * shown newest date first (sort_date, falling back to start_date). Events on
   * the same date are shown latest start time first (e.g. 1:00 PM above
   * 10:30 AM). When same-day events can't be ordered by time (one or both have
   * no readable time, or the times are equal), or an event has no readable
   * date, the original JSON order is kept. The input array is not modified.
   */
  var ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  // "9:30 AM", "1 pm", "10pm", "7PM", "6:30 a.m." (the \b keeps "AM730" out)
  var CLOCK_RE = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?\b/gi;
  // Start without am/pm, joined to a later time that has one:
  // "11:30 - 2:00 PM", "12:00 to 3:00 PM", "4:00–7:00pm", "9:00 & 11:00 AM"
  var RANGE_RE =
    /\b(\d{1,2})(?::(\d{2}))?\s*(?:[-\u2013\u2014]|&|\bto\b|\band\b)\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?\b/gi;

  function plainText(value) {
    return String(value == null ? "" : value)
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;|&#160;/gi, " ")
      .replace(/&amp;/gi, "&");
  }

  function eventDateKey(ev) {
    var candidates = [ev.sort_date, ev.start_date];
    for (var i = 0; i < candidates.length; i++) {
      var v = candidates[i] == null ? "" : String(candidates[i]).trim();
      if (ISO_DATE_RE.test(v)) return v;
    }
    return "";
  }

  function clockToMinutes(hour, minute, meridiem) {
    var h = Number(hour);
    var m = minute == null || minute === "" ? 0 : Number(minute);
    if (!(h >= 1 && h <= 12) || !(m >= 0 && m <= 59)) return null;
    var pm = String(meridiem).toLowerCase() === "p";
    if (h === 12) h = 0;
    return (pm ? h + 12 : h) * 60 + m;
  }

  /** Start time in minutes after midnight, or null when no clock time is found. */
  function firstClockMinutes(text) {
    var s = plainText(text);
    if (!s) return null;
    var found = [];
    var match;
    CLOCK_RE.lastIndex = 0;
    while ((match = CLOCK_RE.exec(s))) {
      // Skip "Doors open at 4:00 pm" so the event's own start time is used.
      var before = s.slice(Math.max(0, match.index - 24), match.index).toLowerCase();
      if (/doors?\s+(?:will\s+)?open/.test(before)) continue;
      var mins = clockToMinutes(match[1], match[2], match[3]);
      if (mins != null) found.push({ index: match.index, minutes: mins });
    }
    RANGE_RE.lastIndex = 0;
    while ((match = RANGE_RE.exec(s))) {
      var startHasMeridiem = /^\s*[ap]/i.test(
        s.slice(match.index + match[1].length + (match[2] ? match[2].length + 1 : 0))
      );
      if (startHasMeridiem) continue; // already captured by CLOCK_RE
      var beforeRange = s.slice(Math.max(0, match.index - 24), match.index).toLowerCase();
      if (/doors?\s+(?:will\s+)?open/.test(beforeRange)) continue;
      var endMer = String(match[5]).toLowerCase();
      var startHour = Number(match[1]);
      var endHour = Number(match[3]);
      // "11:30 - 2:00 PM" starts in the morning; "6:00 - 7:00 AM" stays morning.
      var startMer = endMer;
      if (endMer === "p" && startHour > endHour && startHour !== 12) startMer = "a";
      var rmins = clockToMinutes(match[1], match[2], startMer);
      if (rmins != null) found.push({ index: match.index, minutes: rmins });
    }
    if (!found.length) return null;
    found.sort(function (a, b) {
      return a.index - b.index;
    });
    return found[0].minutes;
  }

  function eventStartMinutes(ev) {
    var sources = [ev.time_text, ev.date_text, ev.body_html];
    for (var i = 0; i < sources.length; i++) {
      if (sources[i] == null || sources[i] === "") continue;
      var mins = firstClockMinutes(sources[i]);
      if (mins != null) return mins;
    }
    return null;
  }

  function sortEventsForDisplay(events) {
    var items = [];
    for (var i = 0; i < events.length; i++) {
      var ev = events[i] || {};
      items.push({
        ev: events[i],
        index: i,
        date: eventDateKey(ev),
        minutes: eventStartMinutes(ev),
      });
    }
    items.sort(function (a, b) {
      if (a.date && b.date) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1; // newest date first
        if (
          a.minutes != null &&
          b.minutes != null &&
          a.minutes !== b.minutes
        ) {
          return b.minutes - a.minutes; // same day: latest start time first
        }
      }
      return a.index - b.index; // stable: keep the JSON order
    });
    var out = [];
    for (var j = 0; j < items.length; j++) out.push(items[j].ev);
    return out;
  }

  function render(container, data) {
    var html = [];
    if (data.introHtml) {
      html.push('<div class="wmi-itinerary-intro">' + data.introHtml + "</div>");
    }
    html.push('<table class="events-list wmi-itinerary-table"><tbody>');

    var events = sortEventsForDisplay(data.events || []);
    var years = collectYears(events);
    var openYears = defaultOpenYears(years);
    var lastYear = null;

    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      var year = ev.year;
      if (year != null && year !== lastYear) {
        lastYear = year;
        var yearKey = String(year);
        var expanded = !!openYears[yearKey];
        html.push(
          '<tr class="wmi-itinerary-year' +
            (expanded ? "" : " is-collapsed") +
            '" data-year="' +
            escapeHtml(yearKey) +
            '" role="button" tabindex="0" aria-expanded="' +
            (expanded ? "true" : "false") +
            '">' +
            "<td>&nbsp;</td>" +
            '<td style="' +
            BODY_TD_STYLE +
            '">' +
            '<h3 class="wmi-itinerary-year-heading">' +
            '<span class="wmi-itinerary-year-indicator" aria-hidden="true">' +
            (expanded ? "\u25BE" : "\u25B8") +
            "</span> " +
            "<strong>" +
            escapeHtml(yearKey) +
            "</strong>" +
            "</h3>" +
            "</td>" +
            "</tr>"
        );
      }

      var yearAttr =
        year != null && year !== ""
          ? String(year)
          : lastYear != null
            ? String(lastYear)
            : "";
      var expandedEv = yearAttr ? !!openYears[yearAttr] : true;
      // Inline display for first paint (beats CMS tr{display:table-row} rules)
      var hideStyle = expandedEv
        ? ""
        : ' style="display:none !important" hidden';

      var flagCell = "&nbsp;";
      if (ev.flag) {
        flagCell =
          '<img class="wmi-itinerary-flag" alt="' +
          escapeHtml(ev.flag_alt || "") +
          '" src="' +
          escapeHtml(ev.flag) +
          '" border="0" style="margin:0" />';
      }

      var body = eventBodyHtml(ev);
      html.push(
        '<tr class="wmi-itinerary-event' +
          (expandedEv ? "" : " is-year-collapsed") +
          '" data-id="' +
          escapeHtml(ev.id || "") +
          '" data-year="' +
          escapeHtml(yearAttr) +
          '"' +
          hideStyle +
          ">" +
          "<td>" +
          flagCell +
          "</td>" +
          '<td style="' +
          BODY_TD_STYLE +
          '">' +
          body +
          "</td>" +
          "</tr>"
      );
    }

    html.push("</tbody></table>");
    if (!events.length) {
      html.push('<p class="wmi-itinerary-empty">No itinerary events loaded.</p>');
    }

    container.innerHTML = html.join("\n");
    container.classList.add("wmi-itinerary-ready");
    // Allow rebinding posters after re-render
    container.removeAttribute("data-wmi-poster-capture");
    wirePosterLightbox(container);
    wireYearToggles(container);
  }

  function showError(container, msg) {
    container.innerHTML =
      '<p class="wmi-itinerary-error">Could not load itinerary: ' +
      escapeHtml(msg) +
      "</p>";
  }

  function boot() {
    var container = findMount();
    if (!container) return;
    var url = dataUrl(container);
    container.innerHTML = '<p class="wmi-itinerary-loading">Loading itinerary…</p>';

    fetch(url, { credentials: "omit", cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status + " for " + url);
        return res.json();
      })
      .then(function (data) {
        render(container, data || {});
      })
      .catch(function (err) {
        showError(container, err && err.message ? err.message : String(err));
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
