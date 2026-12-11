import React, { useEffect, useMemo, useState } from "react";

/* ============ CONFIG — edit here ============ */
// Put garage-kitchen-sign.png in your frontend/public folder.
const API_BASE = (import.meta.env?.VITE_API_BASE || "http://localhost:5008").replace(/\/$/, "");
const SIGNUP_POLL_MS = 30000;
const SIGN_SRC = "/garage-kitchen-sign.png";
const CONTACT_PHONE_DISPLAY = "+1 (437) 421-1721";
const CONTACT_PHONE_TEL = "+14374211721";
const CONTACT_ADDRESS = "2563 Whittaker Dr, Burlington ON L7P 4R1, Canada";
const LOCATION_INITIAL = "Burlington, ON";
const STAMP_LABEL = "8X8";
const HANGING_TAG_TEXT = "FIRST IN BURLINGTON";
const FEAST_LINE = "$8 per plate · 8 crisp pani puris with 8x8 signature flavours.";

/* Fallback seed event — overridden once GET /api/fetch/events responds */
const EVENTS = [
  {
    id: "ev-golgappa-001",
    title: "Gol Gappa Feast",
    start: "2026-12-15T15:00:00-05:00",
    durationMin: 180,
    venue: CONTACT_ADDRESS,
    locationShort: LOCATION_INITIAL,
    tag: "Street Treat",
    stamp: STAMP_LABEL,
    summary: FEAST_LINE,
    details: FEAST_LINE,
    signups: 0,
  },
];

/* Bulb positions measured from the banner (1774×887 image space) */
const BULBS = [[919, 584], [856, 532], [856, 584], [920, 532], [856, 685], [856, 483], [919, 685], [499, 298], [793, 698], [856, 731], [919, 483], [920, 731], [920, 633], [983, 699], [856, 633], [555, 322], [444, 271], [1169, 352], [1219, 326], [1276, 298], [1616, 315], [1446, 215], [1065, 404], [160, 315], [332, 215], [388, 244], [1116, 377], [183, 397], [608, 349], [1391, 244], [662, 376], [718, 404], [1593, 398], [1332, 271], [160, 362], [1616, 362], [1016, 429], [1035, 678], [745, 678], [767, 430], [160, 217], [1495, 447], [234, 424], [282, 447], [1616, 217], [1542, 425], [1078, 658], [701, 658], [1614, 271], [160, 271]];

/* ============ API client ============ */
class ApiError extends Error {
  constructor(msg, status, retryAfterSec, extra = {}) {
    super(msg);
    this.status = status;
    this.retryAfterSec = retryAfterSec;
    this.alreadySignedUp = Boolean(extra.alreadySignedUp);
    this.signups = Number.isFinite(Number(extra.signups)) ? Number(extra.signups) : undefined;
  }
}

async function postJson(path, body) {
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const fallback =
    res.status === 409 || data.alreadySignedUp
      ? "You have already signed up for this event."
      : res.status === 429
      ? "Too many attempts. Please wait a moment."
      : res.status >= 500
      ? "Server error. Please try again shortly."
      : "Something looks wrong with your details.";
  throw new ApiError(data.error || fallback, res.status, data.retryAfterSec, data);
}

async function getJson(path) {
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new ApiError("Can't reach the server.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  throw new ApiError(data.error || `Failed to load ${path}`, res.status, undefined, data);
}

const signupDirect = (name, email, allowNotifications, eventId, metadata) =>
  postJson("/api/signup", {
    name,
    email,
    allowNotifications,
    eventId,
    browserLocation: Intl.DateTimeFormat().resolvedOptions().timeZone,
    metadata,
  });

const fetchAllEvents = () => getJson("/api/fetch/events");
const fetchEventDetails = (eventId) =>
  getJson(`/api/fetch/events/${encodeURIComponent(eventId)}/details`);
const fetchEventSignups = (eventId, email = "") => {
  const q = email ? `?email=${encodeURIComponent(email)}` : "";
  return getJson(`/api/fetch/signups/${encodeURIComponent(eventId)}${q}`);
};

/* ============ Helpers ============ */
const isPast = (e) =>
  typeof e.isPast === "boolean"
    ? e.isPast
    : new Date(e.start).getTime() + (Number(e.durationMin) || 0) * 6e4 < Date.now();
const fmt = (e, o) => new Date(e.start).toLocaleString(undefined, o);
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

function formatEventTitle(rawTitle) {
  const t = String(rawTitle || "").trim();
  if (!t || /^gol\s*gappa\s*treat$/i.test(t)) return "Gol Gappa Feast";
  return t;
}

function getShortPlace(e) {
  if (e.locationShort) return e.locationShort;
  const raw = String(e.venue || LOCATION_INITIAL).trim();
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const city = parts[1].replace(/\s+[A-Z]\d[A-Z].*$/i, "").trim();
    const prov = (parts[2] || "").replace(/\s+[A-Z]\d[A-Z]\s*\d[A-Z]\d.*$/i, "").trim().split(/\s+/)[0];
    return prov ? `${city}, ${prov}` : city;
  }
  return LOCATION_INITIAL;
}

function getFullAddress(e) {
  const v = String(e.venue || "").trim();
  return v || CONTACT_ADDRESS;
}

function getModalFeastLine(e) {
  const raw = String(e.details || e.summary || "").trim();
  if (raw && !/8\$\s*ki\s*plate/i.test(raw)) return raw;
  return FEAST_LINE;
}

function buildReminderPayload(e) {
  const titleLabel = formatEventTitle(e.title);
  const whenStr = fmt(e, { dateStyle: "full", timeStyle: "short" });
  const address = getFullAddress(e);
  const feastInfo = getModalFeastLine(e);
  const title = `${titleLabel} · ${whenStr}`;
  const notes = [`Event: ${titleLabel}`, `When: ${whenStr}`, `Address: ${address}`, feastInfo]
    .filter(Boolean)
    .join("\n");

  const startDate = new Date(e.start);
  const validStart = Number.isNaN(startDate.getTime()) ? new Date() : startDate;
  const endDate = new Date(validStart.getTime() + (Number(e.durationMin) || 180) * 6e4);

  return { title, notes, address, startDate: validStart, endDate };
}

function downloadIcsReminder(e, { title, notes, address, startDate, endDate }) {
  const fmtUtc = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const esc = (s) =>
    String(s || "")
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Garage Kitchen//Events//EN",
    "BEGIN:VEVENT",
    `UID:${e.id || "gk-event"}-${fmtUtc(startDate)}@garagekitchen`,
    `DTSTAMP:${fmtUtc(new Date())}`,
    `DTSTART:${fmtUtc(startDate)}`,
    `DTEND:${fmtUtc(endDate)}`,
    `SUMMARY:${esc(title)}`,
    `LOCATION:${esc(address)}`,
    `DESCRIPTION:${esc(notes)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${formatEventTitle(e.title).toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openDirectionsApp(provider, e) {
  const dest = getFullAddress(e);
  const encoded = encodeURIComponent(dest);
  if (provider === "apple") {
    const isApple = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);
    const url = isApple
      ? `maps://?daddr=${encoded}&dirflg=d`
      : `https://maps.apple.com/?daddr=${encoded}&dirflg=d`;
    window.open(url, "_blank", "noopener");
    return;
  }
  const gUrl = `https://www.google.com/maps/dir/?api=1&destination=${encoded}&travelmode=driving`;
  window.open(gUrl, "_blank", "noopener");
}

function openReminderApp(e) {
  const payload = buildReminderPayload(e);
  const { title, notes, address, startDate, endDate } = payload;
  const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent);

  if (isAppleMobile) {
    const reminderUrl = `x-apple-reminderkit://REMCDReminder?title=${encodeURIComponent(
      title
    )}&notes=${encodeURIComponent(notes)}`;
    window.location.href = reminderUrl;
    return;
  }

  const fmtUtc = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const gCal = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${fmtUtc(startDate)}/${fmtUtc(endDate)}`,
    details: notes,
    location: address,
  });
  window.open("https://calendar.google.com/calendar/render?" + gCal, "_blank", "noopener");
  downloadIcsReminder(e, payload);
}

/* ============ Marquee Plate Component ============ */
function HangingTag({ text = HANGING_TAG_TEXT }) {
  return (
    <span className="plate" aria-label={text}>
      <span className="plate-lights a" aria-hidden="true" />
      <span className="plate-lights b" aria-hidden="true" />
      <span className="plate-star" aria-hidden="true">★</span>
      <span className="plate-text">{text}</span>
      <span className="plate-star" aria-hidden="true">★</span>
    </span>
  );
}

/* ============ Marquee bulbs (Diwali on/off + color loop) ============ */
function Bulbs() {
  const bulbs = useMemo(
    () =>
      BULBS.map(([x, y], i) => {
        const track = ["", "b", "c"][i % 3];
        const step = (i % 5) + 1;
        return {
          x,
          y,
          cls: `${track} s${step}`.trim(),
          d: (2.2 + (i % 6) * 0.35).toFixed(2) + "s",
          dl: "-" + ((i * 0.27) % 3.5).toFixed(2) + "s",
        };
      }),
    []
  );
  return (
    <div aria-hidden="true">
      {bulbs.map((b, i) => (
        <span
          key={i}
          className={"bulb " + b.cls}
          style={{
            left: (b.x / 1774) * 100 + "%",
            top: (b.y / 887) * 100 + "%",
            "--d": b.d,
            "--dl": b.dl,
          }}
        />
      ))}
    </div>
  );
}

/* ============ Call popup modal ============ */
function CallPopup({ onClose }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const copyNumber = () => {
    navigator.clipboard
      ?.writeText(CONTACT_PHONE_DISPLAY)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dlg call-dlg" role="dialog" aria-modal="true" aria-labelledby="call-title">
        <div className="mh">
          <div>
            <p className="eyebrow gold">Garage Kitchen</p>
            <h2 id="call-title">Call Us</h2>
          </div>
          <button className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="mb call-body">
          <p className="call-num">{CONTACT_PHONE_DISPLAY}</p>
          <p className="call-sub">{LOCATION_INITIAL}</p>
          <div className="acts">
            <a className="btn solid" href={`tel:${CONTACT_PHONE_TEL}`}>
              Call Now
            </a>
            <button className="btn" type="button" onClick={copyNumber}>
              {copied ? "Copied!" : "Copy Number"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============ Event modal: details → signup → done (no OTP) ============ */
function EventModal({ ev, onClose, onRegistered, onEventSync }) {
  const [step, setStep] = useState("details");
  const [form, setForm] = useState({ name: "", email: "", notify: true });
  const [errs, setErrs] = useState({});
  const [alert, setAlert] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [showDirPicker, setShowDirPicker] = useState(false);
  const [reminderSavedNote, setReminderSavedNote] = useState("");
  const [result, setResult] = useState(null);

  const past = isPast(ev);
  const displayTitle = formatEventTitle(ev.title);
  const fullAddress = getFullAddress(ev);
  const feastDetailsText = getModalFeastLine(ev);

  useEffect(() => {
    let active = true;
    const syncCountsAndDetails = () => {
      setLoadingDetails(true);
      Promise.allSettled([fetchEventDetails(ev.id), fetchEventSignups(ev.id)]).then(([detRes, sigRes]) => {
        if (!active) return;
        const patch = {};
        if (detRes.status === "fulfilled" && detRes.value && typeof detRes.value === "object") {
          Object.assign(patch, detRes.value);
        }
        if (sigRes.status === "fulfilled" && sigRes.value && Number.isFinite(Number(sigRes.value.signups))) {
          patch.signups = Number(sigRes.value.signups);
        }
        if (Object.keys(patch).length) {
          onEventSync(ev.id, patch);
        }
        setLoadingDetails(false);
      });
    };

    syncCountsAndDetails();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        syncCountsAndDetails();
      }
    }, SIGNUP_POLL_MS);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [ev.id, onEventSync]);

  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  async function submitSignup(e) {
    e.preventDefault();
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const er = {};
    if (name.length < 2 || name.length > 80) er.name = "Name must be 2–80 characters.";
    if (!emailOk(email)) er.email = "Enter a valid email address.";
    setErrs(er);
    setAlert("");
    if (Object.keys(er).length) return;
    setForm((f) => ({ ...f, name, email }));
    setBusy(true);
    try {
      const r = await signupDirect(name, email, form.notify, ev.id, {
        eventId: ev.id,
        eventTitle: displayTitle,
      });
      if (r.alreadySignedUp) {
        if (Number.isFinite(Number(r.signups))) {
          onEventSync(ev.id, { signups: Number(r.signups) });
        }
        setAlert(r.error || r.message || "You have already signed up for this event.");
      } else {
        setResult(r);
        onRegistered(ev.id, Number.isFinite(Number(r.signups)) ? Number(r.signups) : undefined);
        setStep("done");
      }
    } catch (x) {
      if (x.alreadySignedUp || x.status === 409) {
        if (Number.isFinite(x.signups)) {
          onEventSync(ev.id, { signups: x.signups });
        }
        setAlert(x.message || "You have already signed up for this event.");
      } else {
        setAlert(x.message);
      }
    }
    setBusy(false);
  }

  const handleAddReminder = () => {
    openReminderApp({ ...ev, title: displayTitle, details: feastDetailsText });
    setReminderSavedNote("Reminder details included (date, time, address & event info).");
  };

  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="mt">
        <div className="mh">
          <div>
            <div className="badge-line">
              <p className="eyebrow gold">
                {ev.tag}
                {past ? " · Done" : ""}
              </p>
              <span className="stamp">{ev.stamp || STAMP_LABEL}</span>
            </div>
            <h2 id="mt">{displayTitle}</h2>
          </div>
          <button className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="mb">
          {step === "details" && (
            <>
              <dl className="facts">
                <dt>When</dt>
                <dd>{fmt(ev, { dateStyle: "full", timeStyle: "short" })}</dd>
                <dt>Address</dt>
                <dd>{fullAddress}</dd>
                <dt>Signups</dt>
                <dd>{loadingDetails ? `${ev.signups} so far (syncing…)` : `${ev.signups} so far`}</dd>
              </dl>
              <p className="lead-copy" style={{ whiteSpace: "pre-line" }}>
                {feastDetailsText}
              </p>

              <div className="acts">
                {past ? (
                  <p style={{ opacity: 0.7 }}>This event is done. Watch this space for the next one.</p>
                ) : (
                  <>
                    <button className="btn solid" type="button" onClick={() => setStep("signup")}>
                      Sign up
                    </button>
                    <button className="btn" type="button" onClick={handleAddReminder}>
                      Add reminder
                    </button>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => setShowDirPicker((v) => !v)}
                    >
                      Directions
                    </button>
                  </>
                )}
              </div>

              {reminderSavedNote && <p className="info">{reminderSavedNote}</p>}

              {showDirPicker && (
                <div className="dir-box" role="region" aria-label="Choose maps app">
                  <span className="dir-label">Open in:</span>
                  <button
                    className="btn small solid"
                    type="button"
                    onClick={() => openDirectionsApp("apple", ev)}
                  >
                    Apple Maps
                  </button>
                  <button
                    className="btn small"
                    type="button"
                    onClick={() => openDirectionsApp("google", ev)}
                  >
                    Google Maps
                  </button>
                </div>
              )}

              <div className="acts">
                <button className="btn quiet" type="button" onClick={onClose}>
                  Close
                </button>
              </div>
            </>
          )}

          {step === "signup" && (
            <form onSubmit={submitSignup} noValidate>
              <label htmlFor="n">Your name</label>
              <input
                id="n"
                type="text"
                autoComplete="name"
                maxLength={80}
                autoFocus
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <p className="fe">{errs.name}</p>
              <label htmlFor="m">Email</label>
              <input
                id="m"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <p className="fe">{errs.email}</p>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={form.notify}
                  onChange={(e) => setForm({ ...form, notify: e.target.checked })}
                />
                Send me updates and reminders about Garage Kitchen events
              </label>
              {alert && (
                <div className="alert" role="alert">
                  {alert}
                </div>
              )}
              <div className="acts">
                <button className="btn solid" type="submit" disabled={busy}>
                  {busy ? "Signing up…" : "Sign up"}
                </button>
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    setStep("details");
                    setAlert("");
                  }}
                >
                  Back
                </button>
              </div>
            </form>
          )}

          {step === "done" && result && (
            <div className="ok">
              <div className="tick" aria-hidden="true">
                ✓
              </div>
              <h3>{result.message || "You're in!"}</h3>
              <div className="kv">
                <b>Event</b> {displayTitle}
                <br />
                <b>User ID</b> {String(result.userId ?? "—")}
                <br />
                <b>Notifications</b> {(result.allowNotifications ?? form.notify) ? "On" : "Off"}
              </div>
              <div className="acts">
                <button className="btn solid" type="button" onClick={handleAddReminder}>
                  Add reminder
                </button>
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    setForm({ name: "", email: "", notify: true });
                    setResult(null);
                    setStep("signup");
                  }}
                >
                  Register another
                </button>
              </div>
              <div className="acts">
                <button className="btn quiet" type="button" onClick={onClose}>
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============ Event row ============ */
function EventRow({ ev, onOpen }) {
  const past = isPast(ev),
    d = new Date(ev.start),
    displayTitle = formatEventTitle(ev.title);
  return (
    <article className={"ev" + (past ? " done" : "")}>
      <HangingTag text={HANGING_TAG_TEXT} />
      <div className="date">
        <b>{d.getDate()}</b>
        <span>{d.toLocaleString(undefined, { month: "short" })}</span>
      </div>
      <div>
        <h3>
          {displayTitle}{" "}
          <span className="stamp">{ev.stamp || STAMP_LABEL}</span>{" "}
          <button className="det" onClick={() => onOpen(ev.id)} aria-label={`Details for ${displayTitle}`}>
            Details
          </button>{" "}
          <span className={"chip" + (past ? " done" : "")}>{past ? "Done" : "Upcoming"}</span>
        </h3>
        <p className="meta">
          {fmt(ev, { weekday: "short", hour: "numeric", minute: "2-digit" })} · {getShortPlace(ev)}
        </p>
      </div>
      <div className="count">
        <b>{Number(ev.signups) || 0}</b>
        <span>Total signups</span>
      </div>
    </article>
  );
}

/* ============ Page ============ */
export default function Home() {
  const [events, setEvents] = useState(EVENTS);
  const [openId, setOpenId] = useState(null);
  const [callOpen, setCallOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [fetchError, setFetchError] = useState("");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 35);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const syncEvent = useMemo(
    () => (id, patch) => {
      setEvents((cur) => cur.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    },
    []
  );

  useEffect(() => {
    let active = true;

    const loadEvents = (isInitial) => {
      if (isInitial) setLoadingEvents(true);
      fetchAllEvents()
        .then((list) => {
          if (!active || !Array.isArray(list) || !list.length) return;
          setEvents(list);
          setFetchError("");
        })
        .catch((err) => {
          if (!active) return;
          if (isInitial) {
            setFetchError(err?.message || "Showing cached event.");
          }
        })
        .finally(() => {
          if (active && isInitial) setLoadingEvents(false);
        });
    };

    loadEvents(true);

    const pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadEvents(false);
      }
    }, SIGNUP_POLL_MS);

    return () => {
      active = false;
      clearInterval(pollTimer);
    };
  }, []);

  const bump = useMemo(
    () => (id, explicitCount) => {
      if (Number.isFinite(Number(explicitCount))) {
        syncEvent(id, { signups: Number(explicitCount) });
      } else {
        setEvents((cur) =>
          cur.map((e) => (e.id === id ? { ...e, signups: (Number(e.signups) || 0) + 1 } : e))
        );
      }
      fetchEventSignups(id)
        .then((data) => {
          if (data && Number.isFinite(Number(data.signups))) {
            syncEvent(id, {
              signups: Number(data.signups),
              ...(typeof data.isPast === "boolean" ? { isPast: data.isPast } : {}),
            });
          }
        })
        .catch(() => {});
    },
    [syncEvent]
  );

  const scrollToEvents = () => {
    document.getElementById("events")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const upcoming = events.filter((e) => !isPast(e)).sort((a, b) => new Date(a.start) - new Date(b.start));
  const done = events.filter(isPast).sort((a, b) => new Date(b.start) - new Date(a.start));
  const open = events.find((e) => e.id === openId);

  return (
    <div className="gk">
      <style>{CSS}</style>

      <button
        type="button"
        className={"float-left-events" + (scrolled ? " hide" : "")}
        onClick={scrollToEvents}
        aria-label="Scroll to Events section"
      >
        <span>Events</span>
        <span className="chev" aria-hidden="true">↓</span>
      </button>

      <button
        type="button"
        className="float-right-call"
        onClick={() => setCallOpen(true)}
        aria-label="Open call popup"
        title={`Call ${CONTACT_PHONE_DISPLAY}`}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
        </svg>
      </button>

      <header className="hero" id="top">
        <div className="stage" role="img" aria-label="Garage Kitchen vintage marquee sign with Diwali chaser bulbs">
          <img src={SIGN_SRC} alt="" width="1774" height="887" />
          <Bulbs />
        </div>
      </header>

      <section id="events">
        <div className="wrap">
          <p className="eyebrow">What's cooking</p>
          <h2>Events</h2>
          <div className="rule" />
          <p style={{ opacity: 0.78, maxWidth: "56ch" }}>
            Fresh street drops, bold flavours. Tap <b>Details</b> to check the address, sign up, set a reminder, or get directions.
          </p>
          {fetchError && (
            <p className="info" style={{ textAlign: "left", marginTop: ".6rem" }}>
              {fetchError}
            </p>
          )}
          {loadingEvents && !events.length ? (
            <p style={{ opacity: 0.6, marginTop: "1.5rem" }}>Loading events…</p>
          ) : (
            <>
              <h3 className="group">Upcoming events</h3>
              {upcoming.length ? (
                upcoming.map((e) => <EventRow key={e.id} ev={e} onOpen={setOpenId} />)
              ) : (
                <p style={{ opacity: 0.6 }}>Nothing scheduled — check back soon.</p>
              )}
              <h3 className="group">Past events</h3>
              {done.length ? (
                done.map((e) => <EventRow key={e.id} ev={e} onOpen={setOpenId} />)
              ) : (
                <p style={{ opacity: 0.6 }}>No past events yet.</p>
              )}
            </>
          )}
        </div>
      </section>

      <footer id="contact">
        <div className="wrap">
          <a className="brand" href="#top">
            GARAGE KITCHEN
          </a>
          <p>
            {LOCATION_INITIAL} · <a href={`tel:${CONTACT_PHONE_TEL}`}>{CONTACT_PHONE_DISPLAY}</a>
          </p>
          <p style={{ opacity: 0.55, marginTop: ".6rem" }}>© {new Date().getFullYear()} Garage Kitchen</p>
        </div>
      </footer>

      {callOpen && <CallPopup onClose={() => setCallOpen(false)} />}

      {open && (
        <EventModal
          key={open.id}
          ev={open}
          onClose={() => setOpenId(null)}
          onRegistered={bump}
          onEventSync={syncEvent}
        />
      )}
    </div>
  );
}

/* ============ Styles (scoped under .gk) ============ */
const CSS = `
@import url("https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=Rozha+One&display=swap");
@property --c{syntax:"<color>";inherits:true;initial-value:#ffb52e}
.gk{--char:#14110f;--char2:#1d1815;--maroon:#7a1a14;--gold:#d9a21b;--cream:#f3e6c8;--teal:#0f4a4a;--burnt:#c4601d;--line:rgba(217,162,27,.28);--r:4px;
  --display:"Rozha One",Georgia,serif;--body:"DM Sans",system-ui,sans-serif;
  min-height:100vh;background:var(--char);color:var(--cream);font:400 1rem/1.6 var(--body);scroll-behavior:smooth;
  background-image:radial-gradient(rgba(243,230,200,.035) 1px,transparent 1px);background-size:3px 3px}
html{scroll-behavior:smooth}
.gk *{box-sizing:border-box;margin:0}
.gk a{color:inherit}
.gk :focus-visible{outline:2px solid var(--gold);outline-offset:3px}
.gk .wrap{width:100%;padding-inline:clamp(16px,3vw,40px);margin-inline:auto}
.gk .brand{font:1.25rem var(--display);letter-spacing:.06em;text-decoration:none;color:var(--gold)}
.gk .btn{display:inline-block;border:1px solid var(--gold);background:none;color:var(--cream);font:700 .78rem var(--body);letter-spacing:.14em;text-transform:uppercase;
  padding:.78rem 1.2rem;border-radius:var(--r);cursor:pointer;text-decoration:none;text-align:center;transition:transform .2s,background .2s,color .2s}
.gk .btn:hover{transform:translateY(-2px)}
.gk .btn.solid{background:var(--gold);color:var(--char)}.gk .btn.solid:hover{background:var(--cream)}
.gk .btn.quiet{border-color:var(--line)}.gk .btn.small{padding:.48rem .95rem;font-size:.72rem}
.gk .btn:disabled{opacity:.45;cursor:not-allowed;transform:none}

.gk .stamp{display:inline-flex;align-items:center;justify-content:center;
  padding:.14rem .52rem;border:1.5px dashed var(--gold);border-radius:3px;
  background:rgba(217,162,27,.12);color:var(--gold);
  font:700 .7rem/1.1 var(--body);letter-spacing:.18em;text-transform:uppercase;
  transform:rotate(-3deg);box-shadow:inset 0 0 0 1px rgba(243,230,200,.14)}

/* Marquee plate: "FIRST IN BURLINGTON" */
.gk .plate{position:absolute;top:-17px;right:clamp(18px,4vw,54px);z-index:3;
  display:inline-flex;align-items:center;gap:.65rem;
  padding:.54rem 1.22rem .56rem;border-radius:6px;pointer-events:none;
  background:linear-gradient(160deg,#8a1f17,#4a0f0c);
  border:1.5px solid var(--gold);
  box-shadow:0 9px 24px rgba(0,0,0,.68),0 0 22px rgba(217,162,27,.28),inset 0 0 0 1px rgba(243,230,200,.18);
  overflow:visible}
.gk .plate-star{color:var(--gold);font-size:.76rem;line-height:1;text-shadow:0 0 9px var(--gold)}
.gk .plate-text{font:700 .76rem/1 var(--body);letter-spacing:.22em;text-transform:uppercase;white-space:nowrap;
  background:linear-gradient(100deg,var(--gold) 0 40%,#fff6d6 50%,var(--gold) 60% 100%);
  background-size:250% 100%;-webkit-background-clip:text;background-clip:text;
  -webkit-text-fill-color:transparent;color:transparent;animation:gkShine 3.2s linear infinite}
/* chasing bulbs around the plate */
.gk .plate-lights{position:absolute;inset:-7px;border-radius:10px;border:3px dotted var(--gold);pointer-events:none}
.gk .plate-lights.a{animation:gkChase 1s steps(1,end) infinite}
.gk .plate-lights.b{border-color:var(--cream);clip-path:inset(0);animation:gkChaseB 1s steps(1,end) infinite reverse;opacity:.0}
@keyframes gkChase{0%{opacity:1}50%{opacity:.25}100%{opacity:1}}
@keyframes gkChaseB{0%{opacity:.0}50%{opacity:.9}100%{opacity:0}}
@keyframes gkShine{from{background-position:150% 0}to{background-position:-100% 0}}

.gk .badge-line{display:flex;align-items:center;gap:.65rem;flex-wrap:wrap;margin-bottom:.25rem}
.gk .lead-copy{font-size:1.02rem;font-weight:500;color:var(--cream)}
.gk .dir-box{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin-top:.85rem;padding:.75rem .9rem;
  background:var(--char2);border:1px solid var(--line);border-radius:var(--r)}
.gk .dir-label{font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:var(--gold);font-weight:700}

.gk .float-left-events{position:fixed;left:clamp(16px,3vw,40px);bottom:clamp(84px,11vh,118px);z-index:35;
  display:inline-flex;align-items:center;gap:.45rem;
  background:none;border:0;padding:0;color:var(--gold);
  font:400 clamp(1.35rem,2.4vw,1.85rem)/1 var(--display);letter-spacing:.04em;
  cursor:pointer;text-shadow:0 4px 18px rgba(0,0,0,.85);
  transition:opacity .28s ease,transform .28s ease,color .2s}
.gk .float-left-events .chev{font:700 .95rem var(--body);opacity:.85;transition:transform .25s}
.gk .float-left-events:hover{color:var(--cream);transform:translateY(-2px)}
.gk .float-left-events:hover .chev{transform:translateY(3px)}
.gk .float-left-events.hide{opacity:0;transform:translateY(10px);pointer-events:none}

.gk .float-right-call{position:fixed;right:clamp(16px,3vw,40px);bottom:clamp(80px,10.5vh,114px);z-index:35;
  width:50px;height:50px;border-radius:50%;display:grid;place-items:center;
  background:linear-gradient(135deg,var(--maroon),#4a0f0c);border:1.5px solid var(--gold);color:var(--cream);
  cursor:pointer;backdrop-filter:blur(6px);box-shadow:0 12px 30px rgba(0,0,0,.6);
  transition:transform .2s,background .2s,color .2s}
.gk .float-right-call:hover{transform:scale(1.07);background:var(--gold);color:var(--char)}

.gk .hero{position:relative;text-align:center;padding:0;overflow:hidden}
.gk .hero::before{content:"";position:absolute;inset:0;background:radial-gradient(60% 55% at 50% 38%,rgba(196,96,29,.22),transparent 70%);animation:gkbreathe 7s ease-in-out infinite}
@keyframes gkbreathe{50%{opacity:.55}}
.gk .stage{position:relative;width:100%;max-width:100%;margin:0 auto;container-type:inline-size;aspect-ratio:1774/887}
.gk .stage img{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:fill}
.gk .bulb{position:absolute;width:1.08cqw;height:1.08cqw;font-size:1cqw;translate:-50% -50%;border-radius:50%;mix-blend-mode:screen;pointer-events:none;
  --c:#ffc83d;
  background:radial-gradient(circle at 38% 32%,#fff 0 16%,var(--c) 45%,color-mix(in srgb,var(--c) 45%,#000) 100%);
  box-shadow:0 0 .55em var(--c),0 0 1.5em .15em color-mix(in srgb,var(--c) 65%,transparent);
  animation:gkColorA var(--d,2.8s) steps(1,end) infinite var(--dl,0s),gkBlink var(--d,2.8s) ease-in-out infinite var(--dl,0s)}
.gk .bulb.b{animation-name:gkColorB,gkBlink}
.gk .bulb.c{animation-name:gkColorC,gkBlink}
.gk .bulb.s2{--dl:-0.55s}
.gk .bulb.s3{--dl:-1.1s}
.gk .bulb.s4{--dl:-1.65s}
.gk .bulb.s5{--dl:-2.2s}
@keyframes gkBlink{
  0%,14%{opacity:1;scale:1.22;filter:brightness(1.25)}
  28%,48%{opacity:.12;scale:.76;filter:brightness(.35);box-shadow:none}
  62%,84%{opacity:1;scale:1.18;filter:brightness(1.15)}
  92%,100%{opacity:.16;scale:.8;filter:brightness(.4);box-shadow:none}
}
@keyframes gkColorA{0%,24%{--c:#ffc83d}25%,49%{--c:#ff3b2a}50%,74%{--c:#2ee06b}75%,100%{--c:#3d8bff}}
@keyframes gkColorB{0%,24%{--c:#ff3b2a}25%,49%{--c:#3d8bff}50%,74%{--c:#ffc83d}75%,100%{--c:#ff8c1a}}
@keyframes gkColorC{0%,24%{--c:#2ee06b}25%,49%{--c:#ffc83d}50%,74%{--c:#ff3b2a}75%,100%{--c:#3d8bff}}

.gk section{padding:clamp(2rem,5vw,4rem) 0 clamp(3rem,7vw,5.5rem)}
.gk .eyebrow{font-size:.75rem;letter-spacing:.3em;text-transform:uppercase;color:var(--burnt);font-weight:700}
.gk .eyebrow.gold{color:var(--gold)}
.gk h2{font:400 clamp(2rem,5vw,3.2rem)/1.1 var(--display);margin:.4rem 0 .6rem}
.gk .rule{height:10px;margin:1.2rem 0 2rem;background:repeating-linear-gradient(135deg,var(--gold) 0 2px,transparent 2px 9px);opacity:.5}
.gk .group{font:400 .8rem var(--body);letter-spacing:.22em;text-transform:uppercase;color:var(--gold);margin:2.2rem 0 .8rem;display:flex;align-items:center;gap:.8rem}
.gk .group::after{content:"";flex:1;height:1px;background:var(--line)}
.gk .ev{position:relative;display:grid;grid-template-columns:76px 1fr auto;gap:1.2rem;align-items:center;padding:1.1rem 1.2rem;margin-bottom:.7rem;animation:gkin .6s both;
  background:var(--char2);border:1px solid var(--line);border-left:4px solid var(--gold);border-radius:var(--r);transition:transform .25s,border-color .25s,background .25s}
@keyframes gkin{from{opacity:0;transform:translateY(14px)}}
.gk .ev:hover{transform:translateX(4px);border-color:var(--burnt);background:#231d19}
.gk .ev.done{border-left-color:#5a504a;opacity:.72}
.gk .date{text-align:center;line-height:1;border:1px solid var(--line);padding:.55rem 0;border-radius:var(--r)}
.gk .date b{display:block;font:400 2rem var(--display);color:var(--gold)}.gk .date span{font-size:.7rem;letter-spacing:.2em;text-transform:uppercase}
.gk .ev h3{font:400 1.35rem/1.25 var(--display);display:flex;flex-wrap:wrap;align-items:center;gap:.7rem}
.gk .chip{font:700 .65rem var(--body);letter-spacing:.18em;text-transform:uppercase;padding:.25rem .6rem;border-radius:99px;background:var(--teal);color:var(--cream)}
.gk .chip.done{background:#3a332f;color:#b9ab94}
.gk .meta{font-size:.85rem;opacity:.72;margin-top:.25rem}
.gk .det{font:700 .7rem var(--body);letter-spacing:.14em;text-transform:uppercase;background:none;border:1px solid var(--gold);color:var(--gold);padding:.3rem .75rem;border-radius:99px;cursor:pointer;transition:.2s}
.gk .det:hover{background:var(--gold);color:var(--char)}
.gk .count{text-align:right;line-height:1.1}.gk .count b{font:400 1.8rem var(--display);display:block}.gk .count span{font-size:.7rem;letter-spacing:.16em;text-transform:uppercase;opacity:.65}

@media(max-width:640px){
  .gk section{padding:1.75rem 0 5.2rem}
  .gk .wrap{padding-inline:16px}
  .gk .float-left-events{left:16px;bottom:18px;font-size:1.25rem;padding:.35rem .65rem;border-radius:999px;
    background:rgba(20,17,15,.88);border:1px solid var(--line);backdrop-filter:blur(6px)}
  .gk .float-right-call{right:16px;bottom:16px;width:44px;height:44px}
  .gk .plate{top:-14px;right:12px;padding:.4rem .78rem;gap:.4rem}
  .gk .plate-star{font-size:.62rem}
  .gk .plate-text{font-size:.58rem;letter-spacing:.14em}
  .gk .ev{grid-template-columns:58px 1fr;gap:.85rem;padding:1.65rem .95rem 1rem;margin-top:.65rem}
  .gk .ev:hover{transform:none}
  .gk .date{padding:.45rem 0}
  .gk .date b{font-size:1.65rem}
  .gk .ev h3{font-size:1.2rem;gap:.45rem .5rem}
  .gk .meta{font-size:.8rem;margin-top:.35rem}
  .gk .count{grid-column:1/-1;text-align:left;display:flex;gap:.5rem;align-items:baseline;padding-top:.45rem;border-top:1px solid rgba(217,162,27,.14)}
  .gk .count b{font-size:1.45rem}
  .gk .mb{padding:1.15rem}
  .gk .mh{padding:1.15rem 1.2rem .9rem}
  .gk .mh h2{font-size:1.45rem}
  .gk .facts{grid-template-columns:1fr;gap:.15rem;margin:.8rem 0}
  .gk .facts dd{margin-bottom:.55rem}
  .gk .acts{flex-direction:column;gap:.55rem;margin-top:1.1rem}
  .gk .acts .btn{width:100%;flex:none}
  .gk footer{padding:2rem 0 5.5rem}
}

.gk .ov{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:1rem;background:rgba(8,6,5,.8);backdrop-filter:blur(3px)}
.gk .dlg{border:1px solid var(--gold);border-radius:var(--r);background:var(--char);width:min(560px,100%);max-height:92vh;overflow:auto;box-shadow:0 30px 80px #000;animation:gkpop .3s ease}
.gk .call-dlg{width:min(400px,100%)}
.gk .call-body{text-align:center}
.gk .call-num{font:400 1.8rem var(--display);color:var(--gold);margin:.2rem 0 .4rem}
.gk .call-sub{font-size:.88rem;opacity:.75}
@keyframes gkpop{from{opacity:0;transform:translateY(14px) scale(.98)}}
.gk .mh{display:flex;justify-content:space-between;gap:1rem;padding:1.4rem 1.5rem 1rem;background:linear-gradient(135deg,var(--maroon),#4a0f0c);border-bottom:3px solid var(--gold)}
.gk .mh h2{font-size:1.7rem;margin:0}
.gk .x{background:none;border:1px solid var(--cream);color:var(--cream);width:36px;height:36px;border-radius:50%;font-size:1.2rem;cursor:pointer;flex:none}.gk .x:hover{background:var(--cream);color:var(--char)}
.gk .mb{padding:1.5rem}
.gk .facts{display:grid;grid-template-columns:auto 1fr;gap:.35rem 1rem;font-size:.92rem;margin:1rem 0}
.gk .facts dt{color:var(--gold);font-weight:700;letter-spacing:.1em;font-size:.72rem;text-transform:uppercase;padding-top:.2rem}.gk .facts dd{margin:0}
.gk .acts{display:flex;gap:.7rem;flex-wrap:wrap;margin-top:1.4rem}.gk .acts .btn{flex:1}
.gk label{display:block;font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:var(--gold);font-weight:700;margin:1rem 0 .35rem}
.gk input[type=text],.gk input[type=email]{width:100%;padding:.8rem .9rem;background:var(--char2);border:1px solid var(--line);color:var(--cream);font:inherit;border-radius:var(--r)}
.gk input:focus{border-color:var(--gold);outline:none}
.gk .fe{color:#ff8a70;font-size:.8rem;min-height:1.1em;margin-top:.3rem}
.gk .alert{background:rgba(122,26,20,.5);border:1px solid #c0392b;padding:.7rem .9rem;border-radius:var(--r);font-size:.88rem;margin-top:1rem}
.gk .info{color:var(--gold);font-size:.88rem;text-align:center;margin-top:.6rem}
.gk .chk{display:flex;gap:.7rem;align-items:flex-start;margin-top:1.1rem;font-size:.9rem;cursor:pointer;text-transform:none;letter-spacing:0;color:var(--cream);font-weight:400}
.gk .chk input{accent-color:var(--gold);width:18px;height:18px;margin-top:.15rem}
.gk .ok{text-align:center}.gk .ok .tick{font:400 3.2rem var(--display);color:var(--gold)}.gk .ok h3{font:400 1.5rem var(--display)}
.gk .kv{background:var(--char2);border:1px solid var(--line);padding:.9rem 1rem;border-radius:var(--r);text-align:left;margin:1.2rem 0;font-size:.9rem;word-break:break-all}.gk .kv b{color:var(--gold)}
.gk footer{border-top:1px solid var(--line);padding:2.5rem 0;text-align:center;font-size:.85rem;opacity:.85}
.gk footer .brand{display:block;margin-bottom:.5rem}
@media(prefers-reduced-motion:reduce){.gk *{animation:none!important;transition:none!important}.gk .bulb{--c:#ffb52e}}
`;