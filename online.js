(function () {
  "use strict";

  const SUPABASE_URL = "https://llgeeqftjkbxrvhqdmpy.supabase.co";
  const SUPABASE_KEY = "sb_publishable_sNV5AJoFuAzmS2lZ2qbR_A_3eAmnNfj";
  let supabase = null;
  let supabaseLoading = null;

  function ensureSupabase() {
    if (supabase) return Promise.resolve(supabase);
    if (supabaseLoading) return supabaseLoading;
    supabaseLoading = new Promise((resolve, reject) => {
      const initialize = () => {
        try {
          if (!window.supabase || typeof window.supabase.createClient !== "function") throw new Error("تعذر تحميل خدمة اللعب عبر الإنترنت.");
          supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
          resolve(supabase);
        } catch (error) {
          supabaseLoading = null;
          reject(error);
        }
      };
      if (window.supabase && typeof window.supabase.createClient === "function") {
        initialize();
        return;
      }
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.102.0/dist/umd/supabase.min.js";
      script.async = true;
      script.onload = initialize;
      script.onerror = () => {
        supabaseLoading = null;
        reject(new Error("تعذر تحميل مكتبة الاتصال. تحقق من الإنترنت ثم أعد المحاولة."));
      };
      document.head.appendChild(script);
    });
    return supabaseLoading;
  }
  const $ = (id) => document.getElementById(id);
  const screens = ["home-screen", "setup-screen", "game-screen", "handoff-screen", "result-screen", "online-screen", "online-lobby", "online-game"];
  const STORAGE_KEY = "letterChallengeOnlineSession";
  let roomCode = "";
  let playerToken = "";
  let channelKey = "";
  let seat = -1;
  let room = null;
  let channel = null;
  let busy = false;
  let turnTimerId = null;
  let activeTimerKey = "";
  let timeoutInFlight = false;
  let serverClockOffset = 0;
  let timeoutRetryAfter = 0;

  function show(id) {
    screens.forEach((screen) => {
      const node = $(screen);
      if (node) node.classList.toggle("hidden", screen !== id);
    });
  }

  function feedback(message, error) {
    ["online-feedback", "online-lobby-status"].forEach((id) => {
      const node = $(id);
      if (!node) return;
      node.textContent = message || "";
      node.classList.toggle("error", Boolean(error));
    });
  }

  function saveSession() {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ roomCode, playerToken, channelKey, seat }));
  }

  function loadSession() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
      if (!saved || !saved.roomCode || !saved.playerToken || !/^[a-f0-9]{32}$/i.test(saved.channelKey || "") || ![0, 1].includes(saved.seat)) return false;
      roomCode = saved.roomCode;
      playerToken = saved.playerToken;
      channelKey = saved.channelKey;
      seat = saved.seat;
      return true;
    } catch (_) {
      return false;
    }
  }

  function clearSession() {
    if (turnTimerId) clearInterval(turnTimerId);
    turnTimerId = null;
    activeTimerKey = "";
    timeoutInFlight = false;
    if (channel && supabase) supabase.removeChannel(channel);
    channel = null;
    roomCode = "";
    playerToken = "";
    channelKey = "";
    seat = -1;
    room = null;
    sessionStorage.removeItem(STORAGE_KEY);
  }

  function errorText(error) {
    const message = String(error && (error.message || error.details) || "حدث خطأ غير متوقع.");
    return message.replace(/^.*?\(\d+\)\s*/, "").slice(0, 180);
  }

  async function callRpc(name, params) {
    await ensureSupabase();
    const actions = {
      create_online_room: { action: "create", name: params.p_name },
      join_online_room: { action: "join", code: params.p_code, name: params.p_name },
      get_online_room: { action: "snapshot", code: params.p_code, token: params.p_token },
      submit_online_word: { action: "submit", code: params.p_code, token: params.p_token, word: params.p_word },
      advance_online_turn: { action: "timeout", code: params.p_code, token: params.p_token }
    };
    const body = actions[name];
    if (!body) throw new Error("طلب غير معروف.");
    const { data, error } = await supabase.functions.invoke("online-rooms", { body });
    if (error) {
      const response = error.context;
      if (response && typeof response.json === "function") {
        try {
          const payload = await response.json();
          throw new Error(payload.error || error.message);
        } catch (details) {
          if (details instanceof Error && details.message !== error.message) throw details;
        }
      }
      throw error;
    }
    if (data && data.error) throw new Error(data.error);
    return data && data.data;
  }

  async function createRoom() {
    if (busy) return;
    busy = true;
    feedback("جارٍ إنشاء الغرفة...");
    try {
      const name = $("online-name").value.trim();
      const data = await callRpc("create_online_room", { p_name: name });
      roomCode = data.room_code;
      playerToken = data.player_token;
      channelKey = data.channel_key;
      seat = data.seat;
      saveSession();
      await connect();
    } catch (error) {
      feedback(errorText(error), true);
    } finally {
      busy = false;
    }
  }

  async function joinRoom() {
    if (busy) return;
    busy = true;
    feedback("جارٍ الانضمام إلى الغرفة...");
    try {
      const name = $("online-name").value.trim();
      const code = $("online-code").value.trim().toUpperCase();
      const data = await callRpc("join_online_room", { p_code: code, p_name: name });
      roomCode = data.room_code;
      playerToken = data.player_token;
      channelKey = data.channel_key;
      seat = data.seat;
      saveSession();
      await connect();
    } catch (error) {
      feedback(errorText(error), true);
    } finally {
      busy = false;
    }
  }

  async function refreshRoom() {
    const data = await callRpc("get_online_room", { p_code: roomCode, p_token: playerToken });
    room = data;
    const serverNow = Date.parse(data.server_now);
    if (Number.isFinite(serverNow)) serverClockOffset = serverNow - Date.now();
    renderRoom();
  }

  async function connect() {
    await ensureSupabase();
    show("online-lobby");
    $("online-room-code").textContent = roomCode;
    $("online-seat-note").textContent = seat === 0 ? "أنت منشئ الغرفة" : "انضممت إلى الغرفة";
    feedback("تم الاتصال. ننتظر تحديث الغرفة...");
    await refreshRoom();
    if (channel) supabase.removeChannel(channel);
    channel = supabase
      .channel("online-room-pulse-" + channelKey)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "online_room_pulses",
        filter: "channel_key=eq." + channelKey
      }, () => {
        refreshRoom().catch((error) => feedback(errorText(error), true));
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          feedback("انقطع الاتصال اللحظي. حاول تحديث الصفحة.", true);
        }
      });
  }

  function renderPlayers() {
    const players = room.players || [];
    if (room.status !== "waiting") {
      $("online-players").innerHTML = players.map((player, index) => {
        const active = room.current_turn === index && room.status === "playing";
        return '<div class="player-card ' + (active ? "active" : "") + '">' +
          '<div><div class="player-name">' + escapeHtml(player.name) + '</div>' +
          '<div class="player-meta">' + Number(player.score || 0) + ' نقطة · ' + Number(player.hearts ?? 3) + ' قلوب</div></div>' +
          '<span class="online-seat">' + (index === seat ? "أنت" : "الخصم") + '</span></div>';
      }).join("");
      return;
    }
    $("online-players").innerHTML = [0, 1].map((index) => {
      const player = players[index];
      const isYou = index === seat;
      if (!player) {
        return '<article class="lobby-player is-empty" aria-label="مكان اللاعب الآخر">' +
          '<div class="lobby-avatar" aria-hidden="true">؟</div>' +
          '<div class="lobby-player-name">بانتظار الخصم</div>' +
          '<div class="lobby-player-role">المقعد ' + (index + 1) + '</div>' +
          '<span class="lobby-player-state">لم ينضم بعد</span></article>';
      }
      const initial = escapeHtml(Array.from(String(player.name || "ل").trim())[0] || "ل");
      return '<article class="lobby-player ' + (isYou ? "is-you" : "") + '">' +
        '<div class="lobby-avatar" aria-hidden="true">' + initial + '</div>' +
        '<div class="lobby-player-name">' + escapeHtml(player.name) + '</div>' +
        '<div class="lobby-player-role">' + (isYou ? "ملفك في المباراة" : "اللاعب المنافس") + '</div>' +
        '<span class="lobby-player-state">' + (isYou ? "أنت" : "انضم إلى الغرفة") + '</span>' +
        '</article>';
    }).join('<div class="lobby-vs" aria-hidden="true">VS</div>');
  }
  function stopTurnTimer() {
    if (turnTimerId) clearInterval(turnTimerId);
    turnTimerId = null;
    activeTimerKey = "";
    timeoutInFlight = false;
    timeoutRetryAfter = 0;
  }

  function startTurnTimer() {
    const key = String(room.current_turn) + ":" + String(room.turn_started_at);
    if (key === activeTimerKey && turnTimerId) return;
    stopTurnTimer();
    activeTimerKey = key;

    const tick = () => {
      if (!room || room.status !== "playing") return;
      const limit = Math.max(1, Number(room.turn_seconds) || 15);
      const startedAt = Date.parse(room.turn_started_at);
      const elapsed = Number.isFinite(startedAt) ? Math.max(0, (Date.now() + serverClockOffset - startedAt) / 1000) : 0;
      const remaining = Math.max(0, limit - elapsed);
      const timer = $("online-timer");
      const bar = $("online-timer-bar");
      if (timer) timer.textContent = String(Math.ceil(remaining));
      if (bar) {
        bar.style.width = (remaining / limit * 100) + "%";
        bar.style.background = remaining <= 5 ? "var(--red)" : "var(--mint)";
      }
      if (remaining <= 0 && !timeoutInFlight && Date.now() >= timeoutRetryAfter) {
        timeoutInFlight = true;
        callRpc("advance_online_turn", { p_code: roomCode, p_token: playerToken })
          .then(() => {
            timeoutRetryAfter = 0;
            return refreshRoom();
          })
          .catch(() => {
            timeoutRetryAfter = Date.now() + 1000;
            return refreshRoom().catch((error) => feedback(errorText(error), true));
          })
          .finally(() => { timeoutInFlight = false; });
      }
    };

    tick();
    turnTimerId = setInterval(tick, 200);
  }

  function renderRoom() {
    if (!room) return;
    $("online-room-code").textContent = roomCode;
    renderPlayers();
    if (room.status === "waiting") {
      stopTurnTimer();
      show("online-lobby");
      $("online-copy-code").classList.remove("hidden");
      $("online-lobby-title").textContent = "الغرفة جاهزة";
      $("online-lobby-description").textContent = "أرسل رمز الغرفة إلى اللاعب الآخر. ستبدأ الجولة تلقائيًا عند انضمامه.";
      return;
    }
    if (room.status === "playing") {
      $("online-copy-code").classList.remove("hidden");
      show("online-game");
      startTurnTimer();
      const isTurn = room.current_turn === seat;
      $("online-current-turn").textContent = isTurn ? "دورك الآن — اكتب كلمتك" : "دور الخصم الآن";
      $("online-current-turn").classList.toggle("is-yours", isTurn);
      $("online-current-turn").classList.toggle("is-opponent", !isTurn);
      $("online-required-letter").textContent = (room.required_letters || []).join(" / ");
      $("online-last-word").textContent = room.last_word || "";
      $("online-word-history").innerHTML = (room.words || []).map((item) =>
        '<span class="word-chip">' + escapeHtml(item.word) + '</span>'
      ).join("");
      $("online-word-form").classList.toggle("hidden", !isTurn);
      $("online-opponent-wait").classList.toggle("hidden", isTurn);
      $("online-word-input").disabled = !isTurn;
      if (!isTurn) $("online-word-input").blur();
      $("online-submit-word").disabled = !isTurn;
      $("online-feedback-game").textContent = isTurn ? "اكتب كلمة تبدأ بالحرف المطلوب." : "بانتظار دور اللاعب الآخر...";
      $("online-feedback-game").classList.remove("error");
      return;
    }
    stopTurnTimer();
    show("online-lobby");
    $("online-copy-code").classList.add("hidden");
    $("online-room-code").textContent = "—";
    $("online-lobby-title").textContent = "انتهت المباراة";
    const players = room.players || [];
    const eliminated = players.find((player) => Number(player.hearts || 0) <= 0);
    const winner = eliminated ? players.find((player) => player !== eliminated) :
      players.reduce((best, player) => !best || Number(player.score || 0) > Number(best.score || 0) ? player : best, null);
    $("online-lobby-description").textContent = winner
      ? "الفائز: " + winner.name + " · النتيجة " + players.map((player) => player.name + " " + Number(player.score || 0)).join(" — ")
      : "انتهت الجولة بالتعادل.";
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[character]));
  }

  async function submitWord(event) {
    event.preventDefault();
    if (busy || !room || room.current_turn !== seat) return;
    const input = $("online-word-input");
    const word = input.value.trim();
    const gameFeedback = $("online-feedback-game");
    if (!word) {
      gameFeedback.textContent = "اكتب كلمة أولًا.";
      gameFeedback.classList.add("error");
      return;
    }

    busy = true;
    $("online-submit-word").disabled = true;
    gameFeedback.textContent = "جارٍ إرسال الكلمة والتحقق منها...";
    gameFeedback.classList.remove("error");
    try {
      await callRpc("submit_online_word", {
        p_code: roomCode,
        p_token: playerToken,
        p_word: word
      });
      input.value = "";
      await refreshRoom();
    } catch (error) {
      gameFeedback.textContent = errorText(error);
      gameFeedback.classList.add("error");
    } finally {
      busy = false;
      if (room && room.current_turn === seat) $("online-submit-word").disabled = false;
    }
  }

  $("online-mode").addEventListener("click", () => {
    show("online-screen");
    feedback("");
  });
  $("online-back").addEventListener("click", () => show("home-screen"));
  $("online-create").addEventListener("click", createRoom);
  $("online-join").addEventListener("click", joinRoom);
  $("online-word-form").addEventListener("submit", submitWord);
  $("online-copy-code").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      $("online-copy-code").textContent = "تم النسخ";
    } catch (_) {
      $("online-copy-code").textContent = "انسخ الرمز يدويًا";
    }
  });
  $("online-exit").addEventListener("click", () => {
    clearSession();
    show("home-screen");
  });
  $("online-lobby-exit").addEventListener("click", () => {
    clearSession();
    show("home-screen");
  });
  $("online-reconnect").addEventListener("click", () => {
    if (loadSession()) connect().catch((error) => feedback(errorText(error), true));
  });

  if (loadSession()) {
    ensureSupabase().then(connect).catch((error) => {
      show("online-lobby");
      $("online-room-code").textContent = roomCode;
      $("online-seat-note").textContent = seat === 0 ? "أنت منشئ الغرفة" : "انضممت إلى الغرفة";
      feedback(errorText(error) + " يمكنك إعادة الاتصال دون فقدان الغرفة.", true);
    });
  }
})();
