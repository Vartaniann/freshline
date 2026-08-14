import { useState, useEffect, useCallback, useRef } from "react";
import jsQR from "jsqr";
import {
  Scissors, QrCode, Users, Clock, Check, ArrowLeft,
  Bell, Plus, X, UserPlus, ChevronRight, Search, Store
} from "lucide-react";
import {
  getShops, getTickets, joinQueue, addWalkin, callNext as rpcCallNext,
  markDone, removeTicket, subscribeToQueue,
  getMyTicketId, setMyTicketId, clearMyTicketId, estimateWaitMinutes,
} from "./lib/queue";

function Eyebrow({ children }) {
  return (
    <div className="fl-mono text-[11px] tracking-[0.18em] uppercase text-[#B08D57]">
      {children}
    </div>
  );
}

function StatusBadge({ status }) {
  const map = {
    waiting: { label: "Waiting", color: "#B08D57", bg: "rgba(176,141,87,0.14)" },
    called: { label: "Called", color: "#C1442C", bg: "rgba(193,68,44,0.16)" },
    done: { label: "Done", color: "#8AA079", bg: "rgba(138,160,121,0.14)" },
  };
  const s = map[status] || map.waiting;
  return (
    <span
      className="fl-mono text-[11px] uppercase tracking-wide px-2 py-1 rounded-full"
      style={{ color: s.color, background: s.bg }}
    >
      {s.label}
    </span>
  );
}

// ---------- Landing ----------
function Landing({ onPick }) {
  return (
    <div className="min-h-screen flex flex-col justify-between px-6 py-10">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Scissors size={18} color="#B08D57" />
          <Eyebrow>FreshLine</Eyebrow>
        </div>
        <h1 className="fl-display text-[42px] leading-[0.95] mt-3">
          SKIP THE<br />WAITING ROOM.
        </h1>
        <p className="text-[#F3EEE4]/60 text-[15px] mt-4 max-w-[280px]">
          Scan a shop's code, get a number, and walk back in when it's your turn.
        </p>
      </div>

      <div className="space-y-3">
        <button
          onClick={() => onPick("customer")}
          className="fl-btn w-full fl-card rounded-2xl p-5 flex items-center justify-between hover:bg-[#2A241D]"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: "rgba(193,68,44,0.16)" }}>
              <QrCode size={18} color="#C1442C" />
            </div>
            <div className="text-left">
              <div className="font-semibold text-[15px]">I'm a customer</div>
              <div className="text-[13px] text-[#F3EEE4]/50">Join a shop's line</div>
            </div>
          </div>
          <ChevronRight size={18} color="#F3EEE4" className="opacity-40" />
        </button>

        <button
          onClick={() => onPick("staff")}
          className="fl-btn w-full fl-card rounded-2xl p-5 flex items-center justify-between hover:bg-[#2A241D]"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: "rgba(176,141,87,0.16)" }}>
              <Store size={18} color="#B08D57" />
            </div>
            <div className="text-left">
              <div className="font-semibold text-[15px]">I run a shop</div>
              <div className="text-[13px] text-[#F3EEE4]/50">Manage the line</div>
            </div>
          </div>
          <ChevronRight size={18} color="#F3EEE4" className="opacity-40" />
        </button>
      </div>
    </div>
  );
}

// ---------- Real camera QR scanner ----------
function QrScanner({ shops, onScanned, onClose }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const doneRef = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const stop = () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };

    const handleResult = (text) => {
      if (doneRef.current) return;
      doneRef.current = true;
      stop();
      // a real printed QR code encodes the full join URL — just navigate,
      // App's deep-link handling on load takes it from there
      if (/^https?:\/\//i.test(text)) {
        window.location.href = text;
        return;
      }
      // fallback: code just contains the raw shop id
      const match = shops.find((s) => s.id === text.trim());
      if (match) {
        onScanned(match);
      } else {
        doneRef.current = false;
        setError("That code doesn't match a shop we know. Try browsing instead.");
      }
    };

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code && code.data) {
          handleResult(code.data);
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        tick();
      } catch (e) {
        setError("Couldn't access the camera. You can browse shops instead.");
      }
    })();

    return () => {
      cancelled = true;
      stop();
    };
  }, [shops, onScanned]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="fl-mono text-[12px] uppercase tracking-wide text-[#F3EEE4]/60">
          Scan shop code
        </div>
        <button onClick={onClose} className="fl-btn text-[#F3EEE4]">
          <X size={22} />
        </button>
      </div>

      <div className="flex-1 relative flex items-center justify-center overflow-hidden">
        <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted />
        <canvas ref={canvasRef} className="hidden" />
        {!error && (
          <div className="relative w-64 h-64 rounded-2xl" style={{ border: "2px solid #B08D57" }} />
        )}
        {error && (
          <div className="relative px-8 text-center text-[14px] text-[#F3EEE4]/70">{error}</div>
        )}
      </div>

      <button
        onClick={onClose}
        className="fl-btn mx-6 mb-8 rounded-xl py-3.5 font-semibold text-[14px]"
        style={{ background: "#252019", color: "#F3EEE4" }}
      >
        Browse shops instead
      </button>
    </div>
  );
}

// ---------- Shop picker (or scan a real code) ----------
function ShopPicker({ shops, onSelect, onBack, title, subtitle, showStats = true }) {
  const [query, setQuery] = useState("");
  const [stats, setStats] = useState({});
  const [scanning, setScanning] = useState(false);
  const filtered = shops.filter((s) =>
    s.name.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    if (!showStats) return;
    let cancelled = false;
    const loadStats = async () => {
      const entries = await Promise.all(
        shops.map(async (s) => {
          const tickets = await getTickets(s.id);
          const waiting = tickets.filter((t) => t.status === "waiting").length;
          const called = tickets.filter((t) => t.status === "called").length;
          const openChairs = Math.max(0, (s.chairs || 1) - called);
          const wait = estimateWaitMinutes(waiting, s.chairs, s.avgMinutes);
          return [s.id, { waiting, openChairs, wait }];
        })
      );
      if (!cancelled) setStats(Object.fromEntries(entries));
    };
    loadStats();
    const t = setInterval(loadStats, 5000);
    return () => { cancelled = true; clearInterval(t); };
  }, [shops, showStats]);

  return (
    <div className="min-h-screen px-6 py-8">
      <button onClick={onBack} className="fl-btn flex items-center gap-1 text-[#F3EEE4]/60 text-sm mb-6">
        <ArrowLeft size={16} /> Back
      </button>

      <Eyebrow>{subtitle}</Eyebrow>
      <h2 className="fl-display text-[28px] mt-2 mb-6">{title}</h2>

      {scanning && (
        <QrScanner
          shops={shops}
          onScanned={(shop) => { setScanning(false); onSelect(shop); }}
          onClose={() => setScanning(false)}
        />
      )}

      <button
        onClick={() => setScanning(true)}
        className="fl-btn w-full rounded-2xl p-4 mb-5 flex items-center gap-3"
        style={{ background: "#C1442C", color: "#F3EEE4" }}
      >
        <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center">
          <QrCode size={18} />
        </div>
        <div className="text-left">
          <div className="font-semibold text-[15px]">Scan a code</div>
          <div className="text-[12px] opacity-75">Use your camera to join instantly</div>
        </div>
      </button>

      <div className="flex items-center gap-3 mb-5">
        <div className="h-px flex-1 bg-[#F3EEE4]/10" />
        <span className="fl-mono text-[11px] text-[#F3EEE4]/35 uppercase">or browse</span>
        <div className="h-px flex-1 bg-[#F3EEE4]/10" />
      </div>

      <div className="fl-card rounded-xl flex items-center gap-2 px-3 py-2.5 mb-4">
        <Search size={16} color="#F3EEE4" className="opacity-40" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search shops"
          className="bg-transparent outline-none text-sm flex-1 placeholder:text-[#F3EEE4]/30"
        />
      </div>

      <div className="space-y-2">
        {filtered.map((shop) => (
          <button
            key={shop.id}
            onClick={() => onSelect(shop)}
            className="fl-btn w-full fl-card rounded-xl p-4 flex items-center justify-between hover:bg-[#2A241D]"
          >
            <div className="text-left">
              <div className="font-semibold text-[15px]">{shop.name}</div>
              <div className="text-[13px] text-[#F3EEE4]/50">{shop.location}</div>
              {showStats && stats[shop.id] && (
                <div className="flex items-center gap-3 mt-1.5">
                  <span className="fl-mono text-[11px] text-[#B08D57] flex items-center gap-1">
                    <Clock size={11} />
                    {stats[shop.id].waiting === 0 ? "no wait" : `~${stats[shop.id].wait}m wait`}
                  </span>
                  <span className="fl-mono text-[11px] text-[#F3EEE4]/40 flex items-center gap-1">
                    <Users size={11} />
                    {stats[shop.id].waiting} in line
                  </span>
                  {stats[shop.id].openChairs === 0 && (
                    <span className="fl-mono text-[11px]" style={{ color: "#C1442C" }}>chairs full</span>
                  )}
                </div>
              )}
            </div>
            <ChevronRight size={16} color="#F3EEE4" className="opacity-40" />
          </button>
        ))}
        {filtered.length === 0 && (
          <div className="text-center text-[#F3EEE4]/40 text-sm py-10">No shops match "{query}"</div>
        )}
      </div>
    </div>
  );
}

// ---------- Customer: join form ----------
function JoinForm({ shop, onJoined, onBack }) {
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const join = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const ticket = await joinQueue(shop.id, name.trim());
      setMyTicketId(shop.id, ticket.id);
      if ("Notification" in window && Notification.permission === "default") {
        try { await Notification.requestPermission(); } catch (e) {}
      }
      onJoined(ticket);
    } catch (e) {
      setErrorMsg("Couldn't join the line. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen px-6 py-8 flex flex-col">
      <button onClick={onBack} className="fl-btn flex items-center gap-1 text-[#F3EEE4]/60 text-sm mb-6">
        <ArrowLeft size={16} /> Back
      </button>

      <Eyebrow>Joining</Eyebrow>
      <h2 className="fl-display text-[26px] mt-2 mb-1">{shop.name}</h2>
      <div className="text-[#F3EEE4]/50 text-[13px] mb-8">{shop.location}</div>

      <label className="text-[13px] text-[#F3EEE4]/60 mb-2">Your name (optional)</label>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Marcus"
        className="fl-card rounded-xl px-4 py-3.5 text-[15px] outline-none mb-2 placeholder:text-[#F3EEE4]/25"
      />
      {errorMsg && <div className="text-[13px] mb-6" style={{ color: "#C1442C" }}>{errorMsg}</div>}

      <div className="mt-auto pt-6">
        <button
          onClick={join}
          disabled={loading}
          className="fl-btn w-full rounded-xl py-4 font-semibold text-[15px] flex items-center justify-center gap-2"
          style={{ background: "#C1442C", color: "#F3EEE4", opacity: loading ? 0.6 : 1 }}
        >
          {loading ? "Joining..." : "Join the line"}
        </button>
      </div>
    </div>
  );
}

// ---------- Customer: ticket view ----------
function TicketView({ shop, ticketId, onLeave }) {
  const [tickets, setTickets] = useState(null);
  const [justCalled, setJustCalled] = useState(false);
  const wasWaiting = useRef(true);

  const refresh = useCallback(async () => {
    const t = await getTickets(shop.id);
    setTickets(t);
  }, [shop.id]);

  useEffect(() => {
    refresh();
    const unsubscribe = subscribeToQueue(shop.id, refresh);
    return unsubscribe;
  }, [refresh, shop.id]);

  const ticket = tickets?.find((t) => t.id === ticketId);

  useEffect(() => {
    if (ticket?.status === "called" && wasWaiting.current) {
      wasWaiting.current = false;
      setJustCalled(true);
      if ("Notification" in window && Notification.permission === "granted") {
        try { new Notification(`${shop.name}: you're up!`, { body: "Head to the chair now." }); } catch (e) {}
      }
    }
  }, [ticket?.status, shop.name]);

  if (!tickets || !ticket) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6 text-center">
        <div>
          <div className="text-[#F3EEE4]/50 text-sm mb-4">This ticket is no longer active.</div>
          <button onClick={onLeave} className="fl-btn text-sm underline text-[#B08D57]">
            Join a line again
          </button>
        </div>
      </div>
    );
  }

  const ahead = tickets.filter(
    (t) => t.status === "waiting" && t.number < ticket.number
  ).length;
  const estWait = estimateWaitMinutes(ahead, shop.chairs, shop.avgMinutes);

  return (
    <div className="min-h-screen px-6 py-8 flex flex-col">
      <div className="flex items-center justify-between mb-8">
        <div>
          <Eyebrow>{shop.name}</Eyebrow>
          <div className="text-[13px] text-[#F3EEE4]/50 mt-0.5">{shop.location}</div>
        </div>
        <button onClick={onLeave} className="fl-btn text-[#F3EEE4]/40">
          <X size={20} />
        </button>
      </div>

      <div className={`ticket-stub fl-card rounded-3xl px-6 pt-8 pb-6 ${justCalled ? "fl-pop" : ""}`}>
        <div className="text-center">
          <Eyebrow>Your number</Eyebrow>
          <div className="fl-display text-[96px] leading-none mt-2" style={{ color: ticket.status === "called" ? "#C1442C" : "#F3EEE4" }}>
            {String(ticket.number).padStart(3, "0")}
          </div>
          <div className="mt-3 flex justify-center"><StatusBadge status={ticket.status} /></div>
        </div>

        <div className="ticket-divider my-6">
          <div className="ticket-notch-l" />
          <div className="ticket-notch-r" />
        </div>

        {ticket.status === "called" ? (
          <div className="text-center">
            <Bell size={22} color="#C1442C" className="mx-auto mb-2" />
            <div className="font-semibold text-[17px]">It's your turn</div>
            <div className="text-[13px] text-[#F3EEE4]/50 mt-1">
              {ticket.chair ? `Head to Chair ${ticket.chair} now.` : "Head back to the chair now."}
            </div>
          </div>
        ) : (
          <div className="flex justify-around text-center">
            <div>
              <div className="fl-mono text-[22px]">{ahead}</div>
              <div className="text-[11px] text-[#F3EEE4]/45 mt-1">ahead of you</div>
            </div>
            <div>
              <div className="fl-mono text-[22px]">~{estWait}m</div>
              <div className="text-[11px] text-[#F3EEE4]/45 mt-1">est. wait</div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 flex items-center gap-2 text-[13px] text-[#F3EEE4]/40">
        <span className="w-1.5 h-1.5 rounded-full bg-[#8AA079] fl-pulse" />
        Live — updates automatically
      </div>

      <button
        onClick={() => {
          clearMyTicketId(shop.id);
          onLeave();
        }}
        className="fl-btn mt-auto text-[13px] text-[#F3EEE4]/40 underline pt-8"
      >
        Leave the line
      </button>
    </div>
  );
}

// ---------- Customer flow root ----------
function CustomerFlow({ shops, onBack, initialShopId }) {
  const [step, setStep] = useState("pick"); // pick | join | ticket
  const [shop, setShop] = useState(null);
  const [ticketId, setTicketId] = useState(null);

  const handleSelectShop = useCallback(async (s) => {
    setShop(s);
    const existing = getMyTicketId(s.id);
    if (existing) {
      setTicketId(existing);
      setStep("ticket");
    } else {
      setStep("join");
    }
  }, []);

  // deep link from a QR code (e.g. freshline.app/join/fade-club)
  useEffect(() => {
    if (!initialShopId || shops.length === 0) return;
    const match = shops.find((s) => s.id === initialShopId);
    if (match) handleSelectShop(match);
  }, [initialShopId, shops, handleSelectShop]);

  if (step === "pick") {
    return (
      <ShopPicker
        shops={shops}
        onSelect={handleSelectShop}
        onBack={onBack}
        title="Scan to join"
        subtitle="Customer"
      />
    );
  }
  if (step === "join") {
    return (
      <JoinForm
        shop={shop}
        onBack={() => setStep("pick")}
        onJoined={(t) => { setTicketId(t.id); setStep("ticket"); }}
      />
    );
  }
  return (
    <TicketView
      shop={shop}
      ticketId={ticketId}
      onLeave={() => { setTicketId(null); setStep("pick"); }}
    />
  );
}

// ---------- Staff: queue manager ----------
function QueueManager({ shop, onBack }) {
  const [tickets, setTickets] = useState(null);
  const [walkinName, setWalkinName] = useState("");
  const [showWalkin, setShowWalkin] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const t = await getTickets(shop.id);
    setTickets(t);
  }, [shop.id]);

  useEffect(() => {
    refresh();
    const unsubscribe = subscribeToQueue(shop.id, refresh);
    return unsubscribe;
  }, [refresh, shop.id]);

  const handleCallNext = async () => {
    setBusy(true);
    try {
      await rpcCallNext(shop.id);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDone = async (id) => {
    await markDone(id);
    await refresh();
  };

  const handleRemove = async (id) => {
    await removeTicket(id);
    await refresh();
  };

  const handleAddWalkin = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await addWalkin(shop.id, walkinName.trim());
      setWalkinName("");
      setShowWalkin(false);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (!tickets) return null;

  const waiting = tickets.filter((t) => t.status === "waiting").sort((a, b) => a.number - b.number);
  const called = tickets.filter((t) => t.status === "called").sort((a, b) => (a.chair || 0) - (b.chair || 0));
  const chairs = shop.chairs || 1;
  const openChairs = Math.max(0, chairs - called.length);
  const canCallNext = waiting.length > 0 && openChairs > 0 && !busy;

  return (
    <div className="min-h-screen px-6 py-8 flex flex-col">
      <button onClick={onBack} className="fl-btn flex items-center gap-1 text-[#F3EEE4]/60 text-sm mb-6">
        <ArrowLeft size={16} /> Switch shop
      </button>

      <Eyebrow>Managing</Eyebrow>
      <h2 className="fl-display text-[28px] mt-2 mb-6">{shop.name}</h2>

      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className="fl-card rounded-xl p-4">
          <div className="fl-mono text-[26px]">{waiting.length}</div>
          <div className="text-[12px] text-[#F3EEE4]/50 mt-1">waiting</div>
        </div>
        <div className="fl-card rounded-xl p-4">
          <div className="fl-mono text-[26px]" style={{ color: "#C1442C" }}>{called.length}</div>
          <div className="text-[12px] text-[#F3EEE4]/50 mt-1">in chair</div>
        </div>
        <div className="fl-card rounded-xl p-4">
          <div className="fl-mono text-[26px]" style={{ color: openChairs ? "#8AA079" : "#F3EEE4" }}>{openChairs}/{chairs}</div>
          <div className="text-[12px] text-[#F3EEE4]/50 mt-1">chairs open</div>
        </div>
      </div>

      <div className="flex gap-3 mb-6">
        <button
          onClick={handleCallNext}
          disabled={!canCallNext}
          className="fl-btn flex-1 rounded-xl py-3.5 font-semibold text-[14px] flex items-center justify-center gap-2"
          style={{ background: canCallNext ? "#C1442C" : "rgba(243,238,228,0.08)", color: canCallNext ? "#F3EEE4" : "rgba(243,238,228,0.35)" }}
        >
          <Bell size={16} /> {openChairs === 0 && waiting.length > 0 ? "All chairs full" : "Call next"}
        </button>
        <button
          onClick={() => setShowWalkin((v) => !v)}
          className="fl-btn fl-card rounded-xl px-4 flex items-center justify-center"
        >
          <UserPlus size={18} color="#B08D57" />
        </button>
      </div>

      {showWalkin && (
        <div className="fl-card rounded-xl p-4 mb-6 flex gap-2">
          <input
            value={walkinName}
            onChange={(e) => setWalkinName(e.target.value)}
            placeholder="Walk-in name"
            className="bg-transparent outline-none text-sm flex-1 placeholder:text-[#F3EEE4]/25"
          />
          <button onClick={handleAddWalkin} className="fl-btn text-[#B08D57]"><Plus size={18} /></button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto fl-scrollbar space-y-2">
        {called.map((t) => (
          <div key={t.id} className="fl-card rounded-xl p-4 flex items-center justify-between" style={{ borderColor: "rgba(193,68,44,0.35)" }}>
            <div className="flex items-center gap-3">
              <div className="fl-mono text-[18px] w-10" style={{ color: "#C1442C" }}>{String(t.number).padStart(3, "0")}</div>
              <div>
                <div className="text-[14px] font-medium">{t.name}</div>
                <div className="flex items-center gap-2 mt-0.5">
                  <StatusBadge status={t.status} />
                  {t.chair && <span className="fl-mono text-[11px] text-[#F3EEE4]/40">Chair {t.chair}</span>}
                </div>
              </div>
            </div>
            <button
              onClick={() => handleDone(t.id)}
              className="fl-btn w-9 h-9 rounded-full flex items-center justify-center"
              style={{ background: "rgba(138,160,121,0.16)" }}
            >
              <Check size={16} color="#8AA079" />
            </button>
          </div>
        ))}

        {waiting.map((t) => (
          <div key={t.id} className="fl-card rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="fl-mono text-[18px] w-10 text-[#F3EEE4]/70">{String(t.number).padStart(3, "0")}</div>
              <div>
                <div className="text-[14px] font-medium">{t.name}</div>
                <div className="text-[11px] text-[#F3EEE4]/40">
                  {Math.max(1, Math.round((Date.now() - t.joinedAt) / 60000))}m in line
                </div>
              </div>
            </div>
            <button
              onClick={() => handleRemove(t.id)}
              className="fl-btn w-9 h-9 rounded-full flex items-center justify-center"
              style={{ background: "rgba(243,238,228,0.06)" }}
            >
              <X size={15} color="#F3EEE4" className="opacity-50" />
            </button>
          </div>
        ))}

        {waiting.length === 0 && called.length === 0 && (
          <div className="text-center text-[#F3EEE4]/40 text-sm py-16">
            No one's in line right now.
          </div>
        )}
      </div>
    </div>
  );
}

function StaffFlow({ shops, onBack }) {
  const [shop, setShop] = useState(null);
  if (!shop) {
    return (
      <ShopPicker
        shops={shops}
        onSelect={setShop}
        onBack={onBack}
        title="Which shop?"
        subtitle="Staff"
      />
    );
  }
  return <QueueManager shop={shop} onBack={() => setShop(null)} />;
}

// ---------- App root ----------
export default function App() {
  const [role, setRole] = useState("landing"); // landing | customer | staff
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [deepLinkShopId, setDeepLinkShopId] = useState(null);

  useEffect(() => {
    // supports QR codes pointed at yourapp.com/join/<shop-id>
    const match = window.location.pathname.match(/^\/join\/([^/]+)\/?$/);
    if (match) {
      setDeepLinkShopId(match[1]);
      setRole("customer");
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const s = await getShops();
        setShops(s);
        setLoadError(s.length === 0);
      } catch (e) {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <div className="fl-root min-h-screen flex items-center justify-center">
        <Scissors size={22} color="#B08D57" className="fl-pulse" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="fl-root min-h-screen flex items-center justify-center px-8 text-center">
        <div>
          <div className="font-semibold text-[16px] mb-2">Couldn't reach the server</div>
          <div className="text-[13px] text-[#F3EEE4]/50">
            Check your connection, or make sure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
            are set correctly and the schema has been run.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fl-root min-h-screen max-w-[430px] mx-auto">
      {role === "landing" && <Landing onPick={setRole} />}
      {role === "customer" && (
        <CustomerFlow shops={shops} onBack={() => setRole("landing")} initialShopId={deepLinkShopId} />
      )}
      {role === "staff" && <StaffFlow shops={shops} onBack={() => setRole("landing")} />}
    </div>
  );
}
