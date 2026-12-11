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
const MARKETING_LINE = "$8 per plate · 8 crisp pani puris with 8x8 signature flavours.";

/* Fallback seed event — overridden once GET /api/fetch/events responds */
const EVENTS = [
  {
    id: "ev-golgappa-001",
    title: "Gol Gappa Treat",
    start: "2026-12-15T15:00:00-05:00",
    durationMin: 180,
    venue: CONTACT_ADDRESS,
    locationShort: LOCATION_INITIAL,
    tag: "Street Treat",
    stamp: STAMP_LABEL,
    summary: MARKETING_LINE,
    details: MARKETING_LINE,
    signups: 0,
  },
];

/* Bulb positions measured from the banner (1774×887 image space) */
const BULBS = [
  [919, 584], [856, 532], [856, 584], [920, 532], [856, 685], [856, 483], [919, 685], [499, 298],
  [793, 698], [856, 731], [919, 483], [920, 731], [920, 633], [983, 699], [856, 633], [555, 322],
  [444, 271], [1169, 352], [1219, 326], [1276, 298], [1616, 315], [1446, 215], [1065, 404], [160, 315],
  [332, 215], [388, 244], [1116, 377], [183, 397], [608, 349], [1391, 244], [662, 376], [718, 404],
  [1593, 398], [1332, 271], [160, 362], [1616, 362], [1016, 429], [1035, 678], [745, 678], [767, 430],
  [160, 217], [1495, 447], [234, 424], [282, 447], [1616, 217], [1542, 425], [1078, 658], [701, 658],
  [1614, 271], [160, 271],
];

/* ============ API client ============ */
class ApiError extends Error {
  constructor(msg, status, extra = {}) {
    super(msg);
    this.status = status;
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
  throw new ApiError(data.error || fallback, res.status, data);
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
  throw new ApiError(data.error || `Failed to load ${path}`, res.status, data);
}

const directSignup = ({ name, email, eventId, eventTitle, allowNotifications }) =>
  postJson("/api/signup", {
    name,
    email,
    eventId,
    allowNotifications,
    browserLocation: Intl.DateTimeFormat().resolvedOptions().timeZone,
    metadata: { eventTitle },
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
  return String(e.venue || CONTACT_ADDRESS).trim();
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
  const whenStr = fmt(e, { dateStyle: "medium", timeStyle: "short" });
  const title = `${e.title} (${whenStr})`;
  const notes = `${MARKETING_LINE} · ${getFullAddress(e)}`;
  const isApple = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);

  if (isApple) {
    const reminderUrl = `x-apple-reminderkit://REMCDReminder?title=${encodeURIComponent(
      title
    )}&notes=${encodeURIComponent(notes)}`;
    window.location.href = reminderUrl;
    return;
  }

  const s = new Date(e.start);
  const en = new Date(s.getTime() + (Number(e.durationMin) || 120) * 6e4);
  const z = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const gCal = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${z(s)}/${z(en)}`,
    details: notes,
    location: getFullAddress(e),
  });
  window.open("https://calendar.google.com/calendar/render?" + gCal, "_blank", "noopener");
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

/* ============ Event modal: details → direct signup → done ============ */
function EventModal({ ev, onClose, onRegistered, onEventSync }) {
  const [step, setStep] = useState("details");
  const [form, setForm] = useState({ name: "", email: "", notify: true });
  const [errs, setErrs] = useState({});
  const [alert, setAlert] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [showDirPicker, setShowDirPicker] = useState(false);
  const [alreadySignedUpEmail, setAlreadySignedUpEmail] = useState("");
  const [result, setResult] = useState(null);

  const past = isPast(ev);
  const fullAddress = getFullAddress(ev);
  const isBlockedDuplicate =
    Boolean(alreadySignedUpEmail) &&
    form.email.trim().toLowerCase() === alreadySignedUpEmail;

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

  async function checkDuplicateEmail(email) {
    try {
      const status = await fetchEventSignups(ev.id, email);
      if (status && Number.isFinite(Number(status.signups))) {
        onEventSync(ev.id, { signups: Number(status.signups) });
      }
      if (status?.alreadySignedUp) {
        setAlreadySignedUpEmail(email);
        setAlert("You have already signed up for this event.");
        return true;
      }
    } catch {
      // Ignore pre-check error and let backend enforce on submit
    }
    return false;
  }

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

    const isDup = await checkDuplicateEmail(email);
    if (isDup) {
      setBusy(false);
      return;
    }

    try {
      const r = await directSignup({
        name,
        email,
        eventId: ev.id,
        eventTitle: ev.title,
        allowNotifications: form.notify,
      });

      if (r.alreadySignedUp) {
        setAlreadySignedUpEmail(email);
        if (Number.isFinite(Number(r.signups))) {
          onEventSync(ev.id, { signups: Number(r.signups) });
        }
        setAlert(r.error || r.message || "You have already signed up for this event.");
      } else {
        setAlreadySignedUpEmail(email);
        setResult(r);
        onRegistered(ev.id, Number.isFinite(Number(r.signups)) ? Number(r.signups) : undefined);
        setStep("done");
      }
    } catch (x) {
      if (x.alreadySignedUp || x.status === 409) {
        setAlreadySignedUpEmail(email);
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
            <h2 id="mt">{ev.title}</h2>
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
              <p style={{ opacity: 0.92 }}>{MARKETING_LINE}</p>

              <div className="acts">
                {past ? (
                  <p style={{ opacity: 0.7 }}>This event is done. Watch this space for the next one.</p>
                ) : (
                  <>
                    <button className="btn solid" onClick={() => setStep("signup")}>
                      Sign up
                    </button>
                    <button className="btn" type="button" onClick={() => openReminderApp(ev)}>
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
                <button className="btn quiet" onClick={onClose}>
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
                onChange={(e) => {
                  const nextEmail = e.target.value;
                  setForm({ ...form, email: nextEmail });
                  if (alert) setAlert("");
                  if (alreadySignedUpEmail && nextEmail.trim().toLowerCase() !== alreadySignedUpEmail) {
                    setAlreadySignedUpEmail("");
                  }
                }}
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
                <button className="btn solid" type="submit" disabled={busy || isBlockedDuplicate}>
                  {busy ? "Signing up…" : isBlockedDuplicate ? "Already Signed Up" : "Complete Sign Up"}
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
                <b>Event</b> {ev.title}
                <br />
                <b>Notifications</b> {(result.allowNotifications ?? form.notify) ? "On" : "Off"}
              </div>
              <div className="acts">
                <button className="btn solid" type="button" onClick={() => openReminderApp(ev)}>
                  Add reminder
                </button>
              </div>
              <div className="acts">
                <button className="btn quiet" onClick={onClose}>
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
    d = new Date(ev.start);
  return (
    <article className={"ev" + (past ? " done" : "")}>
      <div className="date">
        <b>{d.getDate()}</b>
        <span>{d.toLocaleString(undefined, { month: "short" })}</span>
      </div>
      <div>
        <h3>
          {ev.title}{" "}
          <span className="stamp">{ev.stamp || STAMP_LABEL}</span>{" "}
          <button className="det" onClick={() => onOpen(ev.id)} aria-label={`Details for ${ev.title}`}>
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
            Tap <b>Details</b> on any event to check the address, sign up, set a reminder, or get directions.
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
  min-height:100vh;background:var(--char);color:var(--cream);font-family:var(--body);line-height:1.55;overflow-x:clip}
.gk *,.gk *::before,.gk *::after{box-sizing:border-box}
.gk a{color:inherit}
.gk .wrap{max-width:980px;margin:0 auto;padding:0 1.5rem}
.gk .eyebrow{font-size:.75rem;letter-spacing:.2em;text-transform:uppercase;color:var(--burnt);font-weight:700;margin:0 0 .5rem}
.gk .eyebrow.gold{color:var(--gold)}
.gk h2{font-family:var(--display);font-weight:400;font-size:clamp(2.2rem,5vw,3.4rem);line-height:1;letter-spacing:.01em;margin:0}
.gk .rule{width:56px;height:3px;background:var(--gold);margin:1.1rem 0 1.6rem}

.gk .hero{padding:0;background:var(--char)}
.gk .stage{position:relative;width:100%;margin:0 auto;overflow:hidden;background:#090807;aspect-ratio:1774/887}
.gk .stage img{display:block;width:100%;height:100%;object-fit:fill;user-select:none;-webkit-user-drag:none}
.gk .bulb{position:absolute;width:1.45%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);
  pointer-events:none;mix-blend-mode:screen;--c:#ffb52e;
  background:radial-gradient(circle,#fff 0%,#fff4c2 28%,var(--c) 62%,transparent 78%);
  box-shadow:0 0 6px 1px var(--c),0 0 14px 4px var(--c);
  animation:gk-chase var(--d,2.8s) ease-in-out var(--dl,0s) infinite}
.gk .bulb.b{--c:#ff5a2a}.gk .bulb.c{--c:#38f2b8}
.gk .bulb.s2{animation-delay:calc(var(--dl,0s) - .5s)}.gk .bulb.s3{animation-delay:calc(var(--dl,0s) - 1s)}
.gk .bulb.s4{animation-delay:calc(var(--dl,0s) - 1.5s)}.gk .bulb.s5{animation-delay:calc(var(--dl,0s) - 2s)}
@keyframes gk-chase{
  0%,100%{opacity:1;transform:translate(-50%,-50%) scale(1.06)}
  18%{opacity:.08;transform:translate(-50%,-50%) scale(.75)}
  34%{opacity:.95;transform:translate(-50%,-50%) scale(1.05);--c:#ffb52e}
  52%{opacity:.1;transform:translate(-50%,-50%) scale(.75)}
  68%{opacity:.95;transform:translate(-50%,-50%) scale(1.05);--c:#ff5a2a}
  84%{opacity:.9;transform:translate(-50%,-50%) scale(1.02);--c:#38f2b8}
}

.gk .float-left-events{position:fixed;left:1rem;bottom:1.15rem;z-index:45;display:inline-flex;align-items:center;gap:.45rem;
  padding:.62rem 1rem;border-radius:999px;border:1px solid var(--gold);background:rgba(20,17,15,.92);color:var(--cream);
  font:700 .78rem/1 var(--body);letter-spacing:.12em;text-transform:uppercase;cursor:pointer;
  box-shadow:0 10px 26px rgba(0,0,0,.48);backdrop-filter:blur(8px);transition:transform .2s,opacity .2s,background .2s,color .2s}
.gk .float-left-events:hover{background:var(--gold);color:var(--char);transform:translateY(-2px)}
.gk .float-left-events.hide{opacity:0;pointer-events:none;transform:translateY(10px)}
.gk .float-left-events .chev{display:inline-block;animation:gk-bob 1.5s ease-in-out infinite}
@keyframes gk-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}

.gk .float-right-call{position:fixed;right:1rem;bottom:1.15rem;z-index:45;width:50px;height:50px;border-radius:50%;
  border:1px solid var(--gold);background:var(--gold);color:var(--char);display:grid;place-items:center;cursor:pointer;
  box-shadow:0 12px 28px rgba(0,0,0,.52);transition:transform .2s,background .2s,color .2s}
.gk .float-right-call:hover{transform:translateY(-2px) scale(1.04);background:#e8b32b}

.gk section{padding:4.2rem 0;border-top:1px solid var(--line)}
.gk h3.group{font-family:var(--display);font-weight:400;font-size:1.55rem;margin:2.2rem 0 .8rem;color:var(--gold)}
.gk .ev{display:grid;grid-template-columns:78px 1fr auto;gap:1.2rem;align-items:center;padding:1.15rem 0;border-bottom:1px solid var(--line)}
.gk .ev:last-child{border-bottom:0}.gk .ev.done{opacity:.58}
.gk .date{border:1px solid var(--line);border-radius:var(--r);padding:.55rem .25rem;text-align:center;background:var(--char2)}
.gk .date b{display:block;font-size:1.45rem;line-height:1;color:var(--gold)}.gk .date span{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;opacity:.75}
.gk .ev h3{margin:0 0 .2rem;font-size:1.18rem;display:flex;align-items:center;gap:.55rem;flex-wrap:wrap}
.gk .chip{font-size:.68rem;letter-spacing:.12em;text-transform:uppercase;padding:.18rem .5rem;border-radius:2px;background:var(--teal);color:var(--cream)}
.gk .chip.done{background:rgba(243,230,200,.14)}
.gk .stamp{display:inline-flex;align-items:center;padding:.14rem .48rem;border-radius:999px;border:1px solid rgba(217,162,27,.45);
  background:rgba(217,162,27,.12);color:var(--gold);font-size:.68rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.gk .badge-line{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap;margin-bottom:.25rem}
.gk .badge-line .eyebrow{margin:0}
.gk .det{background:none;border:0;padding:0;color:var(--gold);font:inherit;font-size:.86rem;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.gk .meta{margin:0;color:rgba(243,230,200,.72);font-size:.92rem}
.gk .count{text-align:right;min-width:86px}.gk .count b{display:block;font-size:1.5rem;line-height:1.1;color:var(--cream)}.gk .count span{font-size:.75rem;opacity:.65}

.gk .btn{font:500 .9rem/1 var(--body);padding:.8rem 1.3rem;border-radius:var(--r);border:1px solid var(--line);background:transparent;color:var(--cream);cursor:pointer;transition:.18s}
.gk .btn:hover:not(:disabled){border-color:var(--gold);color:var(--gold)}.gk .btn:disabled{opacity:.45;cursor:not-allowed}
.gk .btn.solid{background:var(--gold);border-color:var(--gold);color:var(--char);font-weight:700}.gk .btn.solid:hover:not(:disabled){background:#e8b32b}
.gk .btn.small{padding:.5rem .85rem;font-size:.82rem}.gk .btn.quiet{border-color:transparent;opacity:.7;padding-left:0;padding-right:0}

.gk footer{border-top:1px solid var(--line);padding:2.4rem 0;text-align:center;color:rgba(243,230,200,.65);font-size:.88rem}
.gk .brand{font-family:var(--display);font-size:1.5rem;color:var(--gold);text-decoration:none;display:inline-block;margin-bottom:.35rem}

.gk .ov{position:fixed;inset:0;background:rgba(0,0,0,.74);display:grid;place-items:center;padding:1rem;z-index:60;animation:gk-fi .16s ease-out}
@keyframes gk-fi{from{opacity:0}}
.gk .dlg{width:100%;max-width:460px;background:var(--char2);border:1px solid var(--gold);border-radius:6px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.75);animation:gk-up .2s ease-out}
@keyframes gk-up{from{transform:translateY(10px);opacity:0}}
.gk .mh{display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;padding:1.25rem 1.4rem;background:var(--maroon);border-bottom:1px solid var(--line)}
.gk .mh h2{font-size:1.55rem}.gk .x{background:none;border:0;color:var(--cream);font-size:1.5rem;line-height:1;cursor:pointer;opacity:.75;padding:0 .2rem}.gk .x:hover{opacity:1}
.gk .mb{padding:1.4rem}
.gk .facts{display:grid;grid-template-columns:auto 1fr;gap:.45rem 1rem;margin:0 0 1.2rem;font-size:.94rem}
.gk .facts dt{opacity:.65}.gk .facts dd{margin:0}
.gk .acts{display:flex;gap:.7rem;flex-wrap:wrap;margin-top:1.15rem}
.gk .dir-box{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap;margin-top:.85rem;padding:.7rem .8rem;border:1px solid var(--line);border-radius:var(--r);background:rgba(20,17,15,.65)}
.gk .dir-label{font-size:.78rem;letter-spacing:.08em;text-transform:uppercase;color:var(--gold);font-weight:700;margin-right:.15rem}
.gk label{display:block;font-size:.82rem;letter-spacing:.06em;text-transform:uppercase;color:rgba(243,230,200,.8);margin-bottom:.35rem}
.gk input[type=text],.gk input[type=email]{width:100%;padding:.72rem .85rem;border-radius:var(--r);border:1px solid var(--line);background:var(--char);color:var(--cream);font:1rem/1.2 var(--body)}
.gk input:focus{outline:none;border-color:var(--gold)}
.gk .fe{color:#ff8a70;font-size:.82rem;min-height:1.1em;margin:.28rem 0 .85rem}
.gk .chk{display:flex;gap:.55rem;align-items:flex-start;text-transform:none;letter-spacing:0;font-size:.88rem;color:var(--cream);cursor:pointer}.gk .chk input{width:auto;margin-top:.2rem;accent-color:var(--gold)}
.gk .alert{background:rgba(122,26,20,.45);border:1px solid #e06c53;color:#ffd4ca;padding:.7rem .85rem;border-radius:var(--r);font-size:.88rem;margin-top:.9rem}
.gk .info{color:var(--gold);font-size:.86rem;margin:.6rem 0 0;text-align:center}
.gk .ok{text-align:center;padding:.4rem 0}.gk .ok .acts{justify-content:center}
.gk .tick{width:50px;height:50px;border-radius:50%;margin:0 auto .8rem;display:grid;place-items:center;font-size:1.5rem;background:rgba(15,74,74,.5);border:1px solid #35a69b;color:#7ef2e6}
.gk .kv{text-align:left;background:var(--char);border:1px solid var(--line);border-radius:var(--r);padding:.8rem 1rem;margin:1rem 0;font-size:.9rem;line-height:1.7}.gk .kv b{color:var(--gold)}

.gk .call-dlg{max-width:360px}
.gk .call-body{text-align:center}
.gk .call-num{margin:0;font-size:1.45rem;font-weight:700;color:var(--gold);letter-spacing:.03em}
.gk .call-sub{margin:.3rem 0 1.1rem;font-size:.88rem;opacity:.75}
.gk .call-body .acts{justify-content:center;margin-top:0}

@media(max-width:600px){
  .gk .ev{grid-template-columns:62px 1fr;gap:.4rem .9rem}.gk .count{grid-column:1/-1;text-align:left;display:flex;align-items:baseline;gap:.45rem;padding-top:.2rem}.gk .count b{font-size:1.1rem}
  .gk .float-left-events{left:.75rem;bottom:.9rem;padding:.58rem .88rem;font-size:.74rem}
  .gk .float-right-call{right:.75rem;bottom:.9rem;width:46px;height:46px}
}
`;