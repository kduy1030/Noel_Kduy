const GATE_PASSCODE = "1030";

const gateScreen = document.getElementById("gate-screen");
const passcodeCard = document.getElementById("passcode-card");
const dots = Array.from(document.querySelectorAll("#pin-dots .dot"));
const gateStatus = document.getElementById("gate-status");
const mainStage = document.getElementById("main-stage");
const giftModal = document.getElementById("gift-modal");
const giftModalTitle = document.getElementById("gift-modal-title");
const giftModalContent = document.getElementById("gift-modal-content");
let modalOpenedAt = -Infinity;
let wishDeleteConfirmTimer = null;



const GIFT_MAGIC_PREFIX = "XMAS-GIFT-v1\n";
const FIREBASE_DB_URL = "https://kduy-noel-wishes-default-rtdb.asia-southeast1.firebasedatabase.app";
const FIREBASE_API_KEY = "AIzaSyBP2SuYrKi5K-d4DIYOUOBiaMKCbpH-0ag";
const ANON_KEY = "noel_anon_session";
const MY_WISH_IDS_KEY = "xmas_my_wish_ids";

let anonSessionRequest = null;

function getAnonSession() {
  if (!anonSessionRequest) {
    anonSessionRequest = requestAnonSession().finally(() => {
      anonSessionRequest = null;
    });
  }
  return anonSessionRequest;
}

async function requestAnonSession() {
  let session = null;
  const storedSession = window.localStorage.getItem(ANON_KEY);
  if (storedSession) {
    try {
      session = JSON.parse(storedSession);
    } catch (error) {
      console.warn("Không thể đọc phiên Firebase Anonymous Auth:", error);
    }
  }

  if (
    session &&
    typeof session.uid === "string" &&
    typeof session.idToken === "string" &&
    typeof session.refreshToken === "string" &&
    Number.isFinite(session.expiresAt) &&
    Date.now() < session.expiresAt
  ) {
    return session;
  }

  const refreshToken = session && typeof session.refreshToken === "string"
    ? session.refreshToken
    : null;
  const isRefreshing = Boolean(refreshToken);
  const response = await window.fetch(
    isRefreshing
      ? `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`
      : `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: {
        "Content-Type": isRefreshing
          ? "application/x-www-form-urlencoded"
          : "application/json"
      },
      body: isRefreshing
        ? new URLSearchParams({
            grant_type: "refresh_token",
            refresh_token: refreshToken
          }).toString()
        : JSON.stringify({ returnSecureToken: true })
    }
  );
  if (!response.ok) {
    throw new Error(`Firebase Anonymous Auth returned HTTP ${response.status}.`);
  }

  const result = await response.json();
  const expiresIn = Number(result.expires_in ?? result.expiresIn);
  const nextSession = {
    uid: isRefreshing ? result.user_id : result.localId,
    idToken: result.id_token ?? result.idToken,
    refreshToken: result.refresh_token ?? result.refreshToken,
    expiresAt: Date.now() + expiresIn * 1000 - 60000
  };
  if (
    typeof nextSession.uid !== "string" ||
    typeof nextSession.idToken !== "string" ||
    typeof nextSession.refreshToken !== "string" ||
    !Number.isFinite(nextSession.expiresAt) ||
    nextSession.expiresAt <= Date.now()
  ) {
    throw new Error("Firebase Anonymous Auth returned an invalid session.");
  }

  window.localStorage.setItem(ANON_KEY, JSON.stringify(nextSession));
  return nextSession;
}

function getMyWishIds() {
  try {
    const stored = window.localStorage.getItem(MY_WISH_IDS_KEY);
    if (!stored) return [];

    const ids = JSON.parse(stored);
    if (!Array.isArray(ids)) throw new TypeError("Danh sách ID điều ước không hợp lệ.");
    return ids.filter((id) => typeof id === "string");
  } catch (error) {
    console.warn("Không thể đọc danh sách điều ước của thiết bị:", error);
    return [];
  }
}

function saveMyWishIds(ids) {
  try {
    window.localStorage.setItem(MY_WISH_IDS_KEY, JSON.stringify(ids));
    return true;
  } catch (error) {
    console.warn("Không thể lưu danh sách điều ước của thiết bị:", error);
    return false;
  }
}

function isMyWish(id) {
  return getMyWishIds().includes(id);
}

function addMyWishId(id) {
  const ids = getMyWishIds();
  if (!ids.includes(id)) ids.push(id);
  return saveMyWishIds(ids);
}

function removeMyWishId(id) {
  return saveMyWishIds(getMyWishIds().filter((storedId) => storedId !== id));
}

function normalizeRecipientName(name) {
  return name.normalize("NFC").trim().toLocaleLowerCase("vi-VN");
}

function normalizeGreetingName(name) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function base64ToBytes(value) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function deriveGiftKey(name, password, usage) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("Trình duyệt không hỗ trợ Web Crypto API.");
  }
  const keyMaterial = new TextEncoder().encode(`${normalizeRecipientName(name)}:${password}`);
  const digest = await window.crypto.subtle.digest("SHA-256", keyMaterial);
  return window.crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [usage]);
}

window.createEncryptedGift = async (name, password, message) => {
  const key = await deriveGiftKey(name, password, "encrypt");
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(`${GIFT_MAGIC_PREFIX}${message}`);
  const encrypted = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const payload = {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted))
  };
  console.log(JSON.stringify(payload, null, 2));
  return payload;
};

function openGiftModal(title, contentBuilder) {
  clearTimeout(wishDeleteConfirmTimer);
  wishDeleteConfirmTimer = null;
  giftModalTitle.textContent = title;
  giftModalContent.replaceChildren();
  contentBuilder(giftModalContent);
  modalOpenedAt = performance.now();
  giftModal.classList.remove("hidden");
  document.getElementById("gift-modal-close").focus();
}

function closeGiftModal() {
  clearTimeout(wishDeleteConfirmTimer);
  wishDeleteConfirmTimer = null;
  giftModal.classList.add("hidden");
  giftModalContent.replaceChildren();
  document.getElementById("ascii-canvas").focus({ preventScroll: true });
}

function showGiftMessage(name, message, wishId = null, ownerId = null) {
  openGiftModal("Merry Christmas", (container) => {
    container.dataset.wishId = wishId === null ? "" : wishId;
    if (name) {
      const greeting = document.createElement("p");
      greeting.className = "gift-greeting";
      greeting.textContent = `${wishId === null ? "To" : "From"} ${name},`;
      container.appendChild(greeting);
    }

    const body = document.createElement("p");
    body.className = "gift-message";
    body.textContent = message;
    container.appendChild(body);

    if (wishId !== null) {
      const addDeleteControls = () => {
        if (container.querySelector(".delete-wish-btn")) return;

        const deleteButton = document.createElement("button");
        deleteButton.id = "delete-wish-btn";
        deleteButton.className = "delete-wish-btn";
        deleteButton.type = "button";
        deleteButton.textContent = "Xóa điều ước";
        const status = document.createElement("p");
        status.className = "delete-wish-status";
        status.setAttribute("aria-live", "polite");

        deleteButton.addEventListener("click", async () => {
          if (performance.now() - modalOpenedAt < 700) return;

          if (deleteButton.dataset.confirming !== "true") {
            deleteButton.dataset.confirming = "true";
            deleteButton.textContent = "Xác nhận xóa?";
            clearTimeout(wishDeleteConfirmTimer);
            wishDeleteConfirmTimer = setTimeout(() => {
              deleteButton.dataset.confirming = "false";
              deleteButton.textContent = "Xóa điều ước";
              wishDeleteConfirmTimer = null;
            }, 3000);
            return;
          }

          clearTimeout(wishDeleteConfirmTimer);
          wishDeleteConfirmTimer = null;
          deleteButton.disabled = true;
          try {
            if (!await AsciiTree3D.deleteWish(wishId)) {
              throw new Error("Không tìm thấy điều ước cần xóa.");
            }
            closeGiftModal();
          } catch (error) {
            console.warn("Không thể xóa điều ước:", error);
            status.textContent = error.message === "Bạn không có quyền xóa điều ước này."
              ? error.message
              : "Chưa thể xóa điều ước. Vui lòng thử lại.";
            deleteButton.disabled = false;
            deleteButton.dataset.confirming = "false";
            deleteButton.textContent = "Xóa điều ước";
          }
        });

        container.append(deleteButton, status);
      };

      if (isMyWish(wishId)) {
        addDeleteControls();
      } else if (typeof ownerId === "string" && ownerId) {
        void getAnonSession()
          .then((session) => {
            if (
              session.uid === ownerId &&
              container.dataset.wishId === wishId &&
              !giftModal.classList.contains("hidden")
            ) {
              addDeleteControls();
            }
          })
          .catch((error) => console.warn("Không thể xác minh quyền xóa điều ước:", error));
      }
    }
  });
}

async function decryptSecretWish(key, payload) {
  try {
    const plaintext = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(payload.iv) },
      key,
      base64ToBytes(payload.ciphertext)
    );
    const decoded = new TextDecoder().decode(plaintext);
    return decoded.startsWith(GIFT_MAGIC_PREFIX)
      ? decoded.slice(GIFT_MAGIC_PREFIX.length)
      : null;
  } catch (error) {
    if (error.name === "OperationError") return null;
    throw error;
  }
}

function showSecretGiftForm() {
  openGiftModal("Mở hộp quà bí mật", (container) => {
    const form = document.createElement("form");
    form.className = "gift-form";

    const nameLabel = document.createElement("label");
    nameLabel.htmlFor = "gift-recipient";
    nameLabel.textContent = "Tên người nhận";
    const nameInput = document.createElement("input");
    nameInput.id = "gift-recipient";
    nameInput.name = "name";
    nameInput.autocomplete = "name";

    const passwordLabel = document.createElement("label");
    passwordLabel.htmlFor = "gift-password";
    passwordLabel.textContent = "Mật khẩu";
    const passwordInput = document.createElement("input");
    passwordInput.id = "gift-password";
    passwordInput.name = "password";
    passwordInput.type = "password";
    passwordInput.autocomplete = "off";
    passwordInput.required = true;

    const status = document.createElement("p");
    status.className = "gift-form-status";
    status.setAttribute("aria-live", "polite");

    const submit = document.createElement("button");
    submit.className = "gift-submit";
    submit.type = "submit";
    submit.textContent = "Mở thiệp";

    form.append(nameLabel, nameInput, passwordLabel, passwordInput, status, submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      status.textContent = "";
      form.classList.remove("shake");

      try {
        let privateGreetingLoaded = false;
        try {
          const response = await window.fetch(`${FIREBASE_DB_URL}/greetings/private.json`, { cache: "no-store" });
          if (!response.ok) throw new Error(`Firebase returned HTTP ${response.status}.`);
          const records = await response.json();
          privateGreetingLoaded = true;
          const candidates = records && typeof records === "object" ? Object.values(records) : [];
          const normalizedInputName = normalizeGreetingName(nameInput.value);
          const record = candidates.find((candidate) => (
            candidate &&
            typeof candidate.label === "string" &&
            normalizedInputName &&
            normalizeGreetingName(candidate.label) === normalizedInputName &&
            typeof candidate.salt === "string" &&
            typeof candidate.iv === "string" &&
            typeof candidate.ciphertext === "string"
          ));
          if (!record) {
            status.textContent = "Không tìm thấy lời chúc cho tên này.";
            return;
          }
          try {
            const message = await decryptGreeting(record, passwordInput.value);
            showGiftMessage(record.label, message);
            return;
          } catch (error) {
            if (error.name !== "OperationError" && error.name !== "InvalidCharacterError" && !(error instanceof TypeError)) {
              throw error;
            }
            status.textContent = "Mã mở khóa chưa đúng. Vui lòng thử lại.";
            form.classList.remove("shake");
            void form.offsetWidth;
            form.classList.add("shake");
            return;
          }
        } catch (error) {
          console.warn("Không thể tải lời chúc riêng:", error);
        }

        if (nameInput.value.trim()) {
          const key = await deriveGiftKey(nameInput.value, passwordInput.value, "decrypt");
          let message = null;
          for (const payload of SECRET_WISHES) {
            message = await decryptSecretWish(key, payload);
            if (message !== null) break;
          }
          if (message !== null) {
            showGiftMessage(nameInput.value.trim(), message);
            return;
          }
        }

        if (!privateGreetingLoaded) {
          status.textContent = "Chưa thể tải lời chúc riêng. Vui lòng thử lại.";
        } else {
          status.textContent = "Không tìm thấy lời chúc cho tên này.";
        }
      } catch (error) {
        status.textContent = error.message || "Không thể mở thiệp lúc này.";
      } finally {
        submit.disabled = false;
      }
    });

    container.appendChild(form);
    nameInput.focus();
  });
}

async function decryptGreeting(record, passcode) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("Trình duyệt không hỗ trợ Web Crypto API.");
  }
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: base64ToBytes(record.salt),
      iterations: 100000,
      hash: "SHA-256"
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plaintext = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(record.iv) },
    key,
    base64ToBytes(record.ciphertext)
  );
  return new TextDecoder().decode(plaintext);
}

function showWishForm() {
  openGiftModal("Gửi điều ước/ lời chúc lên cây", (container) => {
    const form = document.createElement("form");
    form.className = "gift-form";

    const senderLabel = document.createElement("label");
    senderLabel.htmlFor = "wish-sender";
    senderLabel.textContent = "Tên của bạn (không bắt buộc)";
    const senderInput = document.createElement("input");
    senderInput.id = "wish-sender";
    senderInput.name = "sender";
    senderInput.autocomplete = "name";

    const wishLabel = document.createElement("label");
    wishLabel.htmlFor = "wish-text";
    wishLabel.textContent = "Lời ước Giáng sinh";
    const wishInput = document.createElement("textarea");
    wishInput.id = "wish-text";
    wishInput.name = "wish";
    wishInput.maxLength = 120;
    wishInput.required = true;

    const counter = document.createElement("p");
    counter.className = "wish-char-count";
    counter.setAttribute("aria-live", "polite");
    counter.textContent = `0/${wishInput.maxLength}`;
    wishInput.addEventListener("input", () => {
      counter.textContent = `${wishInput.value.length}/${wishInput.maxLength}`;
    });

    const status = document.createElement("p");
    status.className = "gift-form-status";
    status.setAttribute("aria-live", "polite");

    const submit = document.createElement("button");
    submit.className = "gift-submit";
    submit.type = "submit";
    submit.textContent = "Thắp sao điều ước";

    form.append(senderLabel, senderInput, wishLabel, wishInput, counter, status, submit);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const wishText = wishInput.value.trim();
      if (!wishText) {
        status.textContent = "Hãy viết một điều ước trước khi gửi.";
        wishInput.focus();
        return;
      }

      submit.disabled = true;
      try {
        AsciiTree3D.launchWishStar(senderInput.value.trim() || "Một người bạn", wishText);
        closeGiftModal();
      } catch (error) {
        console.error("Không thể khởi chạy sao điều ước:", error);
        status.textContent = "Chưa thể thắp sao lúc này. Vui lòng thử lại.";
        submit.disabled = false;
      }
    });

    container.appendChild(form);
    senderInput.focus();
  });
}

document.getElementById("gift-modal-close").addEventListener("click", closeGiftModal);
giftModal.addEventListener("click", (event) => {
  if (event.target === giftModal) closeGiftModal();
});
document.getElementById("btn-wish").addEventListener("click", showWishForm);
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !giftModal.classList.contains("hidden")) {
    closeGiftModal();
  }
});

// =========================================================
// 1. BỘ PHÁT HỘP NHẠC WEB AUDIO API (LIÊN KHÚC 3 BÀI GIÁNG SINH)
// =========================================================
const AudioController = (() => {
  const btnMute = document.getElementById("btn-mute");
  const btnDown = document.getElementById("btn-vol-down");
  const btnUp = document.getElementById("btn-vol-up");
  const volFill = document.getElementById("vol-bar-fill");

  let volume = 0.7;
  let isMuted = false;
  let isPlaying = false;
  let audioCtx = null;
  let synthTimer = null;

  // Nốt nhạc chuẩn (Hz)
  const N = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, R: 0
  };

  // Liên khúc dài: We Wish You a Merry Christmas -> Jingle Bells -> Silent Night
  const medley = [
    // --- Phần 1: We Wish You a Merry Christmas ---
    [N.C4, 340], [N.F4, 340], [N.F4, 170], [N.G4, 170], [N.F4, 170], [N.E4, 170],
    [N.D4, 340], [N.D4, 340], [N.D4, 340], [N.G4, 340], [N.G4, 170], [N.A4, 170],
    [N.G4, 170], [N.F4, 170], [N.E4, 340], [N.C4, 340], [N.C4, 340], [N.A4, 340],
    [N.A4, 170], [N.B4, 170], [N.A4, 170], [N.G4, 170], [N.F4, 340], [N.D4, 340],
    [N.C4, 170], [N.C4, 170], [N.D4, 340], [N.G4, 340], [N.E4, 340], [N.F4, 680],
    [N.R, 260],

    // --- Phần 2: Jingle Bells ---
    [N.E4, 240], [N.E4, 240], [N.E4, 480],
    [N.E4, 240], [N.E4, 240], [N.E4, 480],
    [N.E4, 240], [N.G4, 240], [N.C4, 340], [N.D4, 140], [N.E4, 720],
    [N.F4, 240], [N.F4, 240], [N.F4, 340], [N.F4, 140],
    [N.F4, 240], [N.E4, 240], [N.E4, 240], [N.E4, 120], [N.E4, 120],
    [N.E4, 240], [N.D4, 240], [N.D4, 240], [N.E4, 240], [N.D4, 480], [N.G4, 520],
    [N.R, 260],

    // --- Phần 3: Silent Night (Đêm Thánh Vô Cùng) ---
    [N.G4, 480], [N.A4, 180], [N.G4, 340], [N.E4, 760],
    [N.G4, 480], [N.A4, 180], [N.G4, 340], [N.E4, 760],
    [N.D5, 620], [N.D5, 320], [N.B4, 760],
    [N.C5, 620], [N.C5, 320], [N.G4, 760],
    [N.A4, 620], [N.A4, 320], [N.C5, 480], [N.B4, 180], [N.A4, 340],
    [N.G4, 480], [N.A4, 180], [N.G4, 340], [N.E4, 760],
    [N.D5, 620], [N.D5, 320], [N.F5, 480], [N.D5, 180], [N.B4, 340],
    [N.C5, 760], [N.E5, 820],
    [N.C5, 480], [N.G4, 180], [N.E4, 340], [N.G4, 480], [N.F4, 180], [N.D4, 340],
    [N.C4, 950], [N.R, 450]
  ];

  function updateUI() {
      const displayVol = isMuted ? 0 : volume;
      if (volFill) volFill.style.width = `${Math.round(displayVol * 100)}%`;
      btnMute.classList.toggle("muted", isMuted || volume === 0);
      btnMute.textContent = isMuted || volume === 0 ? "✕" : "♪";
  }

  function playNote(freq, durMs) {
    if (!freq || isMuted || volume <= 0 || !audioCtx) return;
    const now = audioCtx.currentTime;
    const durationSec = durMs / 1000;

    // Âm chính (chuông hộp nhạc trong trẻo)
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, now);

    // Bồi âm nhẹ ở quãng tám trên tạo tiếng vang pha lê
    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, now);
    const overtoneGain = audioCtx.createGain();
    overtoneGain.gain.setValueAtTime(0.15, now);

    const peak = volume * 0.14;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec * 1.55);

    osc1.connect(gain);
    osc2.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(audioCtx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec * 1.6);
    osc2.stop(now + durationSec * 1.6);
  }

  function start() {
    if (isPlaying) return;
    isPlaying = true;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();

    let step = 0;
    const tick = () => {
      if (!isPlaying) return;
      const [freq, dur] = medley[step % medley.length];
      playNote(freq, dur);
      step++;
      synthTimer = setTimeout(tick, dur + 55);
    };

    updateUI();
    tick();
  }

  btnMute.addEventListener("click", () => {
    isMuted = !isMuted;
    updateUI();
  });

  btnDown.addEventListener("click", () => {
    isMuted = false;
    volume = Math.max(0, +(volume - 0.15).toFixed(2));
    if (volume === 0) isMuted = true;
    updateUI();
  });

  btnUp.addEventListener("click", () => {
    isMuted = false;
    volume = Math.min(1, +(volume + 0.15).toFixed(2));
    updateUI();
  });

  return { start };
})();

// =========================================================
// 2. XỬ LÝ BÀN PHÍM SỐ TRÒN & MỞ KHÓA
// =========================================================
let currentPin = "";
let isLockedInput = false;

function renderDots(state = "normal") {
  dots.forEach((dot, idx) => {
    dot.classList.remove("active", "error");
    if (state === "error") {
      dot.classList.add("error");
    } else if (idx < currentPin.length) {
      dot.classList.add("active");
    }
  });
}

function handleDigit(digit) {
  if (isLockedInput || currentPin.length >= 4) return;
  currentPin += digit;
  gateStatus.textContent = "";
  renderDots("normal");

  if (currentPin.length === 4) {
    if (currentPin === GATE_PASSCODE) {
      isLockedInput = true;
      gateStatus.style.color = "#F2D06B";
      gateStatus.textContent = "Đã mở khóa ✦";
      const motionEvent = window.DeviceMotionEvent;
      if (motionEvent && typeof motionEvent.requestPermission === "function") {
        try {
          Promise.resolve(motionEvent.requestPermission()).then(
            () => launchTreeScene(),
            (error) => {
              console.warn("Không thể xin quyền cảm biến chuyển động:", error);
              launchTreeScene();
            }
          );
        } catch (error) {
          console.warn("Không thể xin quyền cảm biến chuyển động:", error);
          launchTreeScene();
        }
      } else {
        launchTreeScene();
      }
      AudioController.start();
    } else {
      isLockedInput = true;
      renderDots("error");
      gateStatus.style.color = "#F29580";
      gateStatus.textContent = "Mật khẩu chưa đúng";
      passcodeCard.classList.remove("shake");
      void passcodeCard.offsetWidth;
      passcodeCard.classList.add("shake");

      setTimeout(() => {
        currentPin = "";
        isLockedInput = false;
        renderDots("normal");
      }, 480);
    }
  }
}

function handleDelete() {
  if (isLockedInput || currentPin.length === 0) return;
  currentPin = currentPin.slice(0, -1);
  gateStatus.textContent = "";
  renderDots("normal");
}

document.querySelectorAll(".key-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.key;
    const action = btn.dataset.action;
    if (key !== undefined) handleDigit(key);
    else if (action === "delete") handleDelete();
  });
});

// Hỗ trợ bàn phím cứng trên máy tính
window.addEventListener("keydown", (e) => {
  if (gateScreen.style.display === "none") return;
  if (/^[0-9]$/.test(e.key)) {
    const targetBtn = document.querySelector(`.key-btn[data-key="${e.key}"]`);
    if (targetBtn) {
      targetBtn.classList.add("pressed");
      setTimeout(() => targetBtn.classList.remove("pressed"), 120);
    }
    handleDigit(e.key);
  } else if (e.key === "Backspace" || e.key === "Delete") {
    handleDelete();
  }
});

// =========================================================
// 3. ENGINE CÂY THÔNG ASCII 3D XOẮN ỐC & TUYẾT 3D
// =========================================================
const AsciiTree3D = (() => {
  const canvas = document.getElementById("ascii-canvas");
  const ctx = canvas.getContext("2d");
  const blinkButton = document.getElementById("btn-blink");
  const introInstruction = document.getElementById("intro-instruction");
  const ISLAND_RADIUS = 2.15;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let blinkEnabled = false;
  let snowSwirl = 0;
  let introState = "DRIFTING";
  let introTimer = 0;
  let introProgress = 0;
  let hudRevealed = false;
  let interactionGuideAutoCloseTimer = null;
  let introScale = 1;
  let introRotationCos = 1;
  let introRotationSin = 0;
  let introRotation = 0;
  let lastMotionSample = null;
  let lastMotionSource = null;
  let lastMotionTrigger = -Infinity;
  let starOverdriveUntil = 0;
  let starScreenHit = null;
  let pointerDown = null;
  let lastTouchTime = -Infinity;

  // Tham số Camera 3D (Xoay + Tiến/Lùi)
  const cam = {
    rotY: 0,
    rotX: 0.4,
    distance: 4.3,     // Khoảng cách camera (nhỏ = tiến lại gần / phóng to, lớn = lùi xa / thu nhỏ)
    targetDist: 4.3,
    autoSpin: true,
    isDragging: false,
    lastX: 0,
    lastY: 0,
    pinchDist: 0
  };

  // Bộ ký tự đổ bóng từ tối/xa -> sáng/gần
  const SHADE_CHARS = ".:-=+*#%@&";
  // Dữ liệu điểm 3D của cây thông xoắn ốc
  const treePoints = [];
  const snowParticles = [];
  const wishStars = [];
  const shootingStars = [];
  const wishRings = [];
  const WISH_STORAGE_KEY = "xmas_ascii_wishes_v1";
  let nextWishId = 0;
  let firebaseWishData = {};
  let hasFirebaseSnapshot = false;
  let lastPolledWishSnapshot = null;
  let wishPollTimer = null;
  let isPollingWishes = false;
  const SHOOTING_STAR_TRAIL_CHARS = ["✦", "*", "+", "·"];
  const WISH_COMET_TRAIL_COUNT = 7;
  // Bốn cụm đôi xen kẽ hai hộp đơn quanh chân cây.
  const giftBoxes3D = [
    { id: "sec-1", type: "secret", label: "***", x: 1.657, y: -1.22, z: -0.087, size: 0.29, rot: 0.2, cluster: "A", screenHit: null },
    { id: "sec-2", type: "secret", label: "***", x: 1.526, y: -1.22, z: 0.648, size: 0.17, rot: -0.35, cluster: "A", screenHit: null },
    { id: "pub-1", type: "public", label: "^^", x: 0.087, y: -1.22, z: 1.658, size: 0.23, rot: 0.45, cluster: "B", publicMessage: "Chúc bạn một mùa Giáng sinh an lành, ngập tràn niềm vui, yêu thương và những khoảnh khắc ấm áp bên gia đình, bạn bè.", screenHit: null },
    { id: "sec-3", type: "secret", label: "***", x: -0.649, y: -1.22, z: 1.528, size: 0.17, rot: -0.1, cluster: "B", screenHit: null },
    { id: "sec-4", type: "secret", label: "***", x: -1.657, y: -1.22, z: 0.087, size: 0.23, rot: -0.25, cluster: "C", screenHit: null },
    { id: "sec-5", type: "secret", label: "***", x: -1.526, y: -1.22, z: -0.648, size: 0.17, rot: 0.35, cluster: "C", screenHit: null },
    { id: "pub-2", type: "public", label: "^^", x: -0.087, y: -1.22, z: -1.658, size: 0.29, rot: 0.16, cluster: "D", publicMessage: "Mong ánh đèn Giáng sinh mang đến cho bạn thật nhiều bình yên, hy vọng và tiếng cười trong năm mới.", screenHit: null },
    { id: "sec-6", type: "secret", label: "***", x: 0.649, y: -1.22, z: -1.528, size: 0.17, rot: -0.45, cluster: "D", screenHit: null },
    { id: "pub-3", type: "public", label: "^^", x: 0.95, y: -1.22, z: 1.36, size: 0.23, rot: 0.42, publicMessage: "Chúc bạn luôn được ở bên những người mình yêu quý. Giáng sinh vui vẻ và năm mới thật rực rỡ!", screenHit: null },
    { id: "sec-7", type: "secret", label: "***", x: -0.95, y: -1.22, z: -1.36, size: 0.23, rot: -0.3, screenHit: null }
  ];

  async function loadPublicGreeting() {
    const publicGifts = giftBoxes3D.filter((gift) => gift.type === "public");
    const defaultMessages = publicGifts.map((gift) => gift.publicMessage);
    const applyMessages = (messages) => {
      publicGifts.forEach((gift, index) => {
        gift.publicMessage = messages[index % messages.length];
      });
    };

    try {
      const response = await window.fetch(`${FIREBASE_DB_URL}/greetings/public.json`, { cache: "no-store" });
      if (!response.ok) throw new Error(`Firebase returned HTTP ${response.status}.`);
      const data = await response.json();
      const messages = [];
      if (data && typeof data === "object") {
        if (typeof data.message === "string" && data.message.trim()) {
          messages.push(data.message);
        }
        const records = Object.entries(data)
          .filter(([id, record]) => (
            id !== "message" &&
            record &&
            typeof record === "object" &&
            typeof record.message === "string" &&
            record.message.trim()
          ))
          .sort(([idA, a], [idB, b]) => {
            const createdAtA = Number(a.createdAt) || 0;
            const createdAtB = Number(b.createdAt) || 0;
            return createdAtA - createdAtB || idA.localeCompare(idB);
          });
        messages.push(...records.map(([, record]) => record.message));
      }
      applyMessages(messages.length ? messages : defaultMessages);
    } catch (error) {
      applyMessages(defaultMessages);
      console.warn("Không thể tải lời chúc chung; sẽ dùng lời chúc mặc định:", error);
    }
  }

  // Các hạt tuyết lấp lánh & gò tuyết nhỏ cố định trên bề mặt đảo tuyết
  const groundDetails = [];
  function restoreWishStars() {
    try {
      const stored = window.localStorage.getItem(WISH_STORAGE_KEY);
      if (!stored) return;

      const parsed = JSON.parse(stored);
      if (!Array.isArray(parsed)) {
        throw new TypeError("Danh sách điều ước đã lưu không hợp lệ.");
      }

      const validWishes = parsed.filter((wish) => (
        wish &&
        typeof wish.sender === "string" &&
        typeof wish.wishText === "string" &&
        wish.wishText.trim().length > 0 &&
        wish.wishText.length <= 120 &&
        Number.isFinite(wish.x) &&
        Number.isFinite(wish.y) &&
        Number.isFinite(wish.z) &&
        Number.isFinite(wish.createdAt)
      ));
      if (validWishes.length !== parsed.length) {
        console.warn("Một số điều ước đã lưu không hợp lệ và sẽ bị bỏ qua.");
      }

      const seenIds = new Set();
      let idsChanged = false;
      validWishes.forEach((wish, index) => {
        let id = wish.id === undefined || wish.id === null ? "" : String(wish.id);
        if (!id || seenIds.has(id)) {
          id = `wish-${wish.createdAt}-${index}`;
          let suffix = 1;
          while (seenIds.has(id)) {
            id = `wish-${wish.createdAt}-${index}-${suffix}`;
            suffix++;
          }
          wish.id = id;
          idsChanged = true;
        } else {
          wish.id = id;
        }
        seenIds.add(id);
        const point = {
          ...wish,
          type: "wish_star",
          nx: 0,
          ny: 1,
          nz: 0,
          phase: index * Math.PI,
          screenHit: null
        };
        wishStars.push(point);
        treePoints.push(point);
      });
      if (idsChanged) persistWishStars();
    } catch (error) {
      console.warn("Không thể tải các điều ước đã lưu:", error);
    }
  }

  function persistWishStars() {
    const savedWishes = wishStars.map(({ id, sender, wishText, x, y, z, createdAt, ownerId }) => ({
      id,
      sender,
      wishText,
      x,
      y,
      z,
      createdAt,
      ownerId
    }));

    try {
      window.localStorage.setItem(WISH_STORAGE_KEY, JSON.stringify(savedWishes));
    } catch (error) {
      console.warn("Không thể lưu điều ước vào bộ nhớ trình duyệt:", error);
    }
  }

  function serializeWish(wish) {
    const sender = String(wish.sender ?? wish.name ?? "").slice(0, 40);
    const wishText = String(wish.wishText ?? wish.wish ?? "").slice(0, 120);
    return {
      id: wish.id,
      sender,
      wishText,
      name: sender,
      wish: wishText,
      x: wish.x,
      y: wish.y,
      z: wish.z,
      createdAt: wish.createdAt,
      ownerId: wish.ownerId
    };
  }

  function isValidFirebaseWish(wish) {
    const sender = wish && (wish.sender ?? wish.name);
    const wishText = wish && (wish.wishText ?? wish.wish);
    return wish &&
      typeof sender === "string" &&
      sender.length <= 40 &&
      typeof wishText === "string" &&
      wishText.trim().length > 0 &&
      wishText.length <= 120 &&
      Number.isFinite(wish.x) &&
      Number.isFinite(wish.y) &&
      Number.isFinite(wish.z) &&
      Number.isFinite(wish.createdAt);
  }

  async function writeWishToFirebase(wish) {
    try {
      const { uid, idToken } = await getAnonSession();
      wish.ownerId = uid;
      addMyWishId(wish.id);
      persistWishStars();
      const response = await window.fetch(
        `${FIREBASE_DB_URL}/wishes/${encodeURIComponent(wish.id)}.json?auth=${encodeURIComponent(idToken)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...serializeWish(wish), ownerId: uid })
        }
      );
      if (!response.ok) throw new Error(`Firebase returned HTTP ${response.status}.`);
    } catch (error) {
      console.warn("Không thể đồng bộ điều ước lên Firebase:", error);
    }
  }

  async function deleteWishFromFirebase(wishId) {
    const { uid, idToken } = await getAnonSession();
    const wish = wishStars.find((item) => item.id === wishId);
    if (!wish || (wish.ownerId !== uid && !isMyWish(wishId))) {
      throw new Error("Bạn không có quyền xóa điều ước này.");
    }

    try {
      const response = await window.fetch(
        `${FIREBASE_DB_URL}/wishes/${encodeURIComponent(wishId)}.json?auth=${encodeURIComponent(idToken)}`,
        { method: "DELETE" }
      );
      if (response.status === 401 || response.status === 403) {
        throw new Error("Bạn không có quyền xóa điều ước này.");
      }
      if (!response.ok) throw new Error(`Firebase returned HTTP ${response.status}.`);
    } catch (error) {
      console.warn("Không thể xóa điều ước trên Firebase:", error);
      throw error;
    }
  }

  function reconcileFirebaseWishes(data, animateNewStars) {
    const records = new Map();
    if (data && typeof data === "object") {
      Object.entries(data).forEach(([key, wish]) => {
        if (!isValidFirebaseWish(wish)) return;
        const id = wish.id === undefined || wish.id === null ? key : String(wish.id);
        if (id) records.set(id, { ...serializeWish(wish), id });
      });
    }

    let changed = false;
    for (let i = wishStars.length - 1; i >= 0; i--) {
      const current = wishStars[i];
      if (!records.has(current.id)) {
        wishStars.splice(i, 1);
        const pointIndex = treePoints.indexOf(current);
        if (pointIndex !== -1) treePoints.splice(pointIndex, 1);
        changed = true;
      }
    }

    const currentWishes = new Map(wishStars.map((wish) => [wish.id, wish]));
    records.forEach((wish) => {
      const current = currentWishes.get(wish.id);
      if (current) {
        if (
          current.sender !== wish.sender ||
          current.wishText !== wish.wishText ||
          current.x !== wish.x ||
          current.y !== wish.y ||
          current.z !== wish.z ||
          current.createdAt !== wish.createdAt
        ) {
          Object.assign(current, wish, { screenHit: null });
          changed = true;
        }
        return;
      }

      const point = {
        ...wish,
        type: "wish_star",
        nx: 0,
        ny: 1,
        nz: 0,
        phase: wishStars.length * Math.PI,
        screenHit: null
      };
      wishStars.push(point);
      treePoints.push(point);
      if (animateNewStars) {
        wishRings.push({ x: point.x, y: point.y, z: point.z, startedAt: performance.now() });
      }
      changed = true;
    });

    if (changed) persistWishStars();
  }

  function acceptFirebaseSnapshot(data) {
    firebaseWishData = data && typeof data === "object" ? data : {};
    const animateNewStars = hasFirebaseSnapshot;
    hasFirebaseSnapshot = true;
    reconcileFirebaseWishes(firebaseWishData, animateNewStars);
    persistWishStars();
  }

  function setFirebaseWishPath(path, value) {
    const segments = path.split("/").filter(Boolean);
    if (!segments.length) {
      const nextData = value && typeof value === "object" ? value : {};
      if (JSON.stringify(firebaseWishData) === JSON.stringify(nextData)) return false;
      firebaseWishData = nextData;
      return true;
    }

    let parent = firebaseWishData;
    for (let i = 0; i < segments.length - 1; i++) {
      const segment = segments[i];
      if (!parent[segment] || typeof parent[segment] !== "object") {
        if (value === null) return false;
        parent[segment] = {};
      }
      parent = parent[segment];
    }
    const key = segments[segments.length - 1];
    if (value === null) {
      if (!Object.prototype.hasOwnProperty.call(parent, key)) return false;
      delete parent[key];
      return true;
    }
    if (JSON.stringify(parent[key]) === JSON.stringify(value)) return false;
    parent[key] = value;
    return true;
  }

  function handleFirebaseWishEvent(type, event) {
    try {
      const update = JSON.parse(event.data);
      let changed = false;
      if (type === "put") {
        const path = update.path || "/";
        if (path === "/") {
          acceptFirebaseSnapshot(update.data);
          return;
        }
        changed = setFirebaseWishPath(path, update.data);
        if (update.data === null) {
          acceptFirebaseSnapshot(firebaseWishData);
          return;
        }
      } else if (type === "patch" && update.data && typeof update.data === "object") {
        Object.entries(update.data).forEach(([key, value]) => {
          changed = setFirebaseWishPath(`${update.path || "/"}/${key}`, value) || changed;
        });
      }
      if (changed || !hasFirebaseSnapshot) acceptFirebaseSnapshot(firebaseWishData);
    } catch (error) {
      console.warn("Không thể xử lý cập nhật điều ước từ Firebase:", error);
    }
  }

  function startWishPolling() {
    if (wishPollTimer !== null) return;

    const pollWishes = async () => {
      if (document.hidden || isPollingWishes) return;
      isPollingWishes = true;
      try {
        const response = await window.fetch(`${FIREBASE_DB_URL}/wishes.json`, { cache: "no-store" });
        if (!response.ok) throw new Error(`Firebase returned HTTP ${response.status}.`);
        const data = await response.json();
        const snapshot = JSON.stringify(data);
        if (snapshot !== lastPolledWishSnapshot) {
          lastPolledWishSnapshot = snapshot;
          acceptFirebaseSnapshot(data);
        }
      } catch (error) {
        console.warn("Không thể tải điều ước từ Firebase:", error);
      } finally {
        isPollingWishes = false;
      }
    };

    void pollWishes();
    wishPollTimer = window.setInterval(pollWishes, 15000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void pollWishes();
    });
  }

  function startFirebaseWishSync() {
    if (typeof window.EventSource !== "function") {
      startWishPolling();
      return;
    }

    try {
      const stream = new window.EventSource(`${FIREBASE_DB_URL}/wishes.json`);
      stream.addEventListener("put", (event) => handleFirebaseWishEvent("put", event));
      stream.addEventListener("patch", (event) => handleFirebaseWishEvent("patch", event));
      stream.onerror = () => {
        stream.close();
        startWishPolling();
      };
    } catch (error) {
      console.warn("Không thể mở Firebase stream; chuyển sang polling:", error);
      startWishPolling();
    }
  }

  function addLandedWishStar(wish) {
    const point = {
      ...wish,
      type: "wish_star",
      nx: 0,
      ny: 1,
      nz: 0,
      phase: wishStars.length * Math.PI,
      screenHit: null
    };
    wishStars.push(point);
    treePoints.push(point);
    wishRings.push({ x: point.x, y: point.y, z: point.z, startedAt: performance.now() });
    persistWishStars();
    void writeWishToFirebase(point);
  }

  function createWishId() {
    let id;
    do {
      id = `wish-${Date.now()}-${nextWishId++}`;
    } while (wishStars.some((wish) => wish.id === id) || shootingStars.some((star) => star.wish.id === id));
    return id;
  }

  async function deleteWish(id) {
    if (!wishStars.some((wish) => wish.id === id)) return false;

    await deleteWishFromFirebase(id);

    for (let i = wishStars.length - 1; i >= 0; i--) {
      if (wishStars[i].id === id) wishStars.splice(i, 1);
    }
    for (let i = treePoints.length - 1; i >= 0; i--) {
      if (treePoints[i].type === "wish_star" && treePoints[i].id === id) treePoints.splice(i, 1);
    }
    saveMyWishIds(getMyWishIds().filter((wishId) => wishId !== id));
    persistWishStars();
    return true;
  }

  function updateShootingStars(now, renderList, cosY, sinY, cosX, sinX, fov) {
    for (let starIndex = shootingStars.length - 1; starIndex >= 0; starIndex--) {
      const star = shootingStars[starIndex];
      const progress = Math.min(1, (now - star.startedAt) / star.duration);
      if (progress >= 1) {
        addLandedWishStar(star.wish);
        shootingStars.splice(starIndex, 1);
        continue;
      }

      const eased = progress * progress * (3 - 2 * progress);
      const angle = star.startAngle + Math.PI * 3 * eased;
      const radius = star.startRadius + (star.targetRadius - star.startRadius) * eased;
      const orbitX = Math.cos(angle) * radius;
      const orbitZ = Math.sin(angle) * radius;
      const endOrbitX = Math.cos(star.startAngle + Math.PI * 3) * star.targetRadius;
      const endOrbitZ = Math.sin(star.startAngle + Math.PI * 3) * star.targetRadius;
      const x = orbitX + (star.wish.x - endOrbitX) * eased;
      const z = orbitZ + (star.wish.z - endOrbitZ) * eased;
      const y = star.startY + (star.wish.y - star.startY) * eased + Math.sin(progress * Math.PI) * 0.48;

      star.history.push({ x, y, z });
      if (star.history.length > 14) star.history.shift();

      const head = project3D(x, y, z, cosY, sinY, cosX, sinX, fov);
      if (!head) continue;

      for (let i = 0; i < star.history.length; i++) {
        const trail = star.history[i];
        const point = project3D(trail.x, trail.y, trail.z, cosY, sinY, cosX, sinX, fov);
        if (!point) continue;
        const trailProgress = (i + 1) / star.history.length;
        const colorBlend = 1 - trailProgress;
        renderList.push({
          x: point.screenX,
          y: point.screenY,
          z: point.zCam,
          char: SHOOTING_STAR_TRAIL_CHARS[i % SHOOTING_STAR_TRAIL_CHARS.length],
          color: `rgb(${Math.round(242 + 2 * colorBlend)}, ${Math.round(208 + 39 * colorBlend)}, ${Math.round(107 + 144 * colorBlend)})`,
          size: Math.max(5, head.scale * 0.04 * (0.45 + trailProgress * 0.35)),
          alpha: 0.08 + trailProgress * 0.62,
          glow: false,
          shadowBlur: 0
        });
      }

      renderList.push({
        x: head.screenX,
        y: head.screenY,
        z: head.zCam - 0.001,
        char: "✦",
        color: "#F2D06B",
        size: Math.max(12, Math.min(20, head.scale * 0.075)),
        glow: false,
        shadowBlur: 0
      });
    }
  }

  function drawWishRings(now, cosY, sinY, cosX, sinX, fov) {
    for (let i = wishRings.length - 1; i >= 0; i--) {
      const ring = wishRings[i];
      const progress = (now - ring.startedAt) / 760;
      if (progress >= 1) {
        wishRings.splice(i, 1);
        continue;
      }

      const point = project3D(ring.x, ring.y, ring.z, cosY, sinY, cosX, sinX, fov);
      if (!point) continue;
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.strokeStyle = "#F2D06B";
      ctx.lineWidth = 2 * (1 - progress) + 0.5;
      ctx.beginPath();
      ctx.arc(point.screenX, point.screenY, 5 + progress * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function buildGroundDetails() {
    groundDetails.length = 0;
    for (let i = 0; i < 65; i++) {
      const r = 0.35 + Math.random() * (ISLAND_RADIUS - 0.45);
      const theta = Math.random() * Math.PI * 2;
      groundDetails.push({
        x: Math.cos(theta) * r,
        y: -1.205,
        z: Math.sin(theta) * r,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function buildSpiralTree() {
    treePoints.length = 0;

    // 1. Dải xoắn ốc chính (2 dải lồng nhau tạo hình nón hiện đại có chiều dày 3D)
    const totalSteps = 540;
    const turns = 5.5; // Số vòng xoắn từ đáy lên đỉnh

    for (let strand = 0; strand < 2; strand++) {
      const phaseOffset = strand * Math.PI;
      for (let i = 0; i <= totalSteps; i++) {
        const t = i / totalSteps; // 0 (đáy) -> 1 (đỉnh)
        const y = -1.15 + t * 2.25;
        const baseRadius = Math.pow(1 - t, 0.92) * 1.12;
        const baseAngle = t * turns * Math.PI * 2 + phaseOffset;

        // Tạo tiết diện ống 3D cho mỗi vòng xoắn để có đổ bóng khối rõ rệt
        const tubeRings = strand === 0 ? 7 : 4;
        const tubeRadius = (1 - t * 0.65) * (strand === 0 ? 0.085 : 0.045);

        for (let r = 0; r < tubeRings; r++) {
          const phi = (r / tubeRings) * Math.PI * 2;
          const radialOffset = Math.cos(phi) * tubeRadius;
          const verticalOffset = Math.sin(phi) * tubeRadius;

          const rad = Math.max(0, baseRadius + radialOffset);
          const x = Math.cos(baseAngle) * rad;
          const z = Math.sin(baseAngle) * rad;

          // Pháp tuyến bề mặt để tính đổ bóng ánh sáng 3D
          const nx = Math.cos(baseAngle) * Math.cos(phi);
          const ny = Math.sin(phi) * 0.7 + 0.3;
          const nz = Math.sin(baseAngle) * Math.cos(phi);

          let type = strand === 0 ? "ribbon" : "inner";
          // Điểm xuyết quả châu / đèn trang trí dọc theo rìa xoắn ốc
          const blinkIndex = strand === 0 && r === 0 && i % 24 === 0 && t < 0.94
            ? Math.floor(i / 53)
            : -1;
          if (blinkIndex >= 0) {
            type = blinkIndex % 2 === 0 ? "ornament_coral" : "ornament_gold";
          }

          treePoints.push({ x, y: y + verticalOffset, z, nx, ny, nz, type, blinkIndex });
        }
      }
    }

    // 2. Lõi nón mờ bên trong tạo chiều sâu khối (hiệu ứng sương xanh đêm)
    for (let i = 0; i < 240; i++) {
      const t = Math.random();
      const y = -1.1 + t * 2.15;
      const rad = (1 - t) * 0.72 * Math.sqrt(Math.random());
      const theta = Math.random() * Math.PI * 2;
      treePoints.push({
        x: Math.cos(theta) * rad,
        y,
        z: Math.sin(theta) * rad,
        nx: Math.cos(theta),
        ny: 0.2,
        nz: Math.sin(theta),
        type: "core"
      });
    }

    // 3. Vòng sáng chân đế 3D
    for (let i = 0; i < 90; i++) {
      const theta = (i / 90) * Math.PI * 2;
      const rad = 1.24;
      treePoints.push({
        x: Math.cos(theta) * rad,
        y: -1.18,
        z: Math.sin(theta) * rad,
        nx: 0,
        ny: 1,
        nz: 0,
        type: "base"
      });
    }

    // 4. Ngôi sao 3D trên đỉnh cây (y = 1.24)
    const starCenterY = 1.24;
    const starSpikes = 5;
    for (let s = 0; s < starSpikes * 2; s++) {
      const angle = (s / (starSpikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const outerR = s % 2 === 0 ? 0.22 : 0.09;
      for (let step = 1; step <= 4; step++) {
        const frac = step / 4;
        const sx = Math.cos(angle) * outerR * frac;
        const sy = starCenterY - Math.sin(angle) * outerR * frac;
        // Tạo độ dày 3D cho ngôi sao
        [-0.03, 0, 0.03].forEach((sz) => {
          treePoints.push({
            x: sx,
            y: sy,
            z: sz,
            nx: 0,
            ny: 0.4,
            nz: sz >= 0 ? 1 : -1,
            type: "star",
            starCore: s === 0 && step === 1 && sz === 0
          });
        });
      }
    }
  }

  function buildSnow() {
    snowParticles.length = 0;
    const count = 500;
    const snowChars = [".", "*", "+", "❄", "·"];
    const viewRadius = getIntroSnowRadius();
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = viewRadius * Math.sqrt(Math.random());
      snowParticles.push({
        x: Math.cos(angle) * radius,
        y: -2.8 + Math.random() * 5.8,
        z: Math.sin(angle) * radius,
        speedY: 0.004 + Math.random() * 0.008,
        driftPhase: Math.random() * Math.PI * 2,
        char: snowChars[i % snowChars.length]
      });
    }
  }

  function getIntroSnowRadius() {
    const fov = Math.max(1, Math.min(width * 0.85, height * 0.68));
    return Math.max(3.2, cam.distance * Math.max(width, height) / fov * 0.72);
  }

  function beginVortex() {
    if (introState !== "DRIFTING") return;
    introState = "VORTEX";
    introTimer = performance.now();
    introProgress = 0;
    if (introInstruction) introInstruction.classList.add("intro-instruction-hidden");
    for (const particle of snowParticles) {
      particle.vortexStartX = particle.x;
      particle.vortexStartY = particle.y;
      particle.vortexStartZ = particle.z;
      particle.vortexAngle = Math.atan2(particle.z, particle.x);
      particle.vortexRadius = Math.hypot(particle.x, particle.z);
    }
  }

  function beginBlooming(now) {
    introState = "BLOOMING";
    introTimer = now;
    introProgress = 0;
    for (const particle of snowParticles) {
      const angle = particle.vortexAngle;
      const radius = ISLAND_RADIUS * Math.sqrt(Math.random());
      particle.bloomTargetX = Math.cos(angle) * radius;
      particle.bloomTargetY = -1.15 + Math.random() * 3.4;
      particle.bloomTargetZ = Math.sin(angle) * radius;
    }
  }

  function easeOutBack(value) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(value - 1, 3) + c1 * Math.pow(value - 1, 2);
  }

  function updateIntro(now) {
    if (introState === "VORTEX") {
      introProgress = Math.min(1, (now - introTimer) / 1200);
      const eased = introProgress * introProgress * (3 - 2 * introProgress);
      for (const particle of snowParticles) {
        const radius = particle.vortexRadius * (1 - eased);
        const angle = particle.vortexAngle + eased * Math.PI * 5;
        particle.x = Math.cos(angle) * radius;
        particle.z = Math.sin(angle) * radius;
        particle.y = 0.15 + (particle.vortexStartY - 0.15) * (1 - eased);
      }
      if (introProgress >= 1) beginBlooming(now);
    } else if (introState === "BLOOMING") {
      introProgress = Math.min(1, (now - introTimer) / 1200);
      const progress = introProgress;
      for (const particle of snowParticles) {
        particle.x = particle.bloomTargetX * progress;
        particle.y = 0.15 + (particle.bloomTargetY - 0.15) * progress;
        particle.z = particle.bloomTargetZ * progress;
      }
      if (introProgress >= 1) {
        introState = "ACTIVE";
        activateInteractionGuide();
      }
    }
  }

  function setInteractionGuideOpen(isOpen) {
    const guide = document.getElementById("interaction-guide");
    const toggle = document.getElementById("interaction-guide-toggle");
    const panel = document.getElementById("interaction-guide-panel");
    if (!guide || !toggle || !panel) return;

    clearTimeout(interactionGuideAutoCloseTimer);
    interactionGuideAutoCloseTimer = null;
    guide.classList.toggle("is-open", isOpen);
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.setAttribute("aria-label", isOpen ? "Đóng hướng dẫn thao tác" : "Mở hướng dẫn thao tác");
    panel.setAttribute("aria-hidden", String(!isOpen));
    if (isOpen) {
      interactionGuideAutoCloseTimer = window.setTimeout(() => {
        setInteractionGuideOpen(false);
      }, 8000);
    }
  }

  function activateInteractionGuide() {
    mainStage.classList.add("active");
    setInteractionGuideOpen(true);
  }

  function getBloomProgress(start, index, stagger) {
    return Math.max(0, Math.min(1, (introProgress - start - index * stagger) / (1 - start - index * stagger)));
  }

  function triggerSnowSwirl() {
    if (introState !== "ACTIVE") return;
    snowSwirl = 1.0;
    for (const particle of snowParticles) {
      if (particle.y < 0.15 && Math.random() < 0.65) {
        particle.y = -0.55 + Math.random() * 0.7;
      }
    }
  }

  function launchWishStar(sender, wishText) {
    const text = wishText.trim();
    if (!text || text.length > 120) {
      throw new TypeError("Điều ước phải có từ 1 đến 120 ký tự.");
    }

    const t = 0.18 + Math.random() * 0.67;
    const treeRadius = Math.pow(1 - t, 0.92) * 1.12;
    const targetAngle = t * 5.5 * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
    const targetRadius = treeRadius + 0.11;
    const wish = {
      id: createWishId(),
      sender: sender.trim() || "Một người bạn",
      wishText: text,
      x: Math.cos(targetAngle) * targetRadius,
      y: -1.15 + t * 2.25,
      z: Math.sin(targetAngle) * targetRadius,
      createdAt: Date.now()
    };
    const startAngle = Math.atan2(-Math.cos(cam.rotY), -Math.sin(cam.rotY));
    const startRadius = ISLAND_RADIUS * 0.9;

    shootingStars.push({
      wish,
      startedAt: performance.now(),
      duration: 1800,
      startAngle,
      startRadius,
      startY: -1.08,
      targetRadius,
      history: []
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (introState === "DRIFTING") {
      const radius = getIntroSnowRadius();
      for (const particle of snowParticles) {
        const angle = Math.random() * Math.PI * 2;
        const particleRadius = radius * Math.sqrt(Math.random());
        particle.x = Math.cos(angle) * particleRadius;
        particle.z = Math.sin(angle) * particleRadius;
      }
    }
  }

  // Phép chiếu 3D -> 2D với Z-depth
  function project3D(x, y, z, cosY, sinY, cosX, sinX, fov) {
    if (introState === "BLOOMING" || (introState === "ACTIVE" && introRotation !== 0)) {
      const localX = x;
      const localZ = z;
      x = (localX * introRotationCos - localZ * introRotationSin) * introScale;
      z = (localZ * introRotationCos + localX * introRotationSin) * introScale;
      y = 0.15 + (y - 0.15) * introScale;
    }

    // Xoay quanh trục Y
    const x1 = x * cosY - z * sinY;
    const z1 = z * cosY + x * sinY;

    // Xoay quanh trục X (nghiêng camera)
    const y2 = y * cosX - z1 * sinX;
    const z2 = z1 * cosX + y * sinX;

    // Dịch theo khoảng cách camera (tiến lên / lùi lại)
    const zCam = z2 + cam.distance;
    if (zCam <= 0.35) return null; // Cắt điểm nằm sau mặt phẳng camera

    const scale = fov / zCam;
    const screenX = width * 0.5 + x1 * scale;
    const screenY = height * 0.52 - y2 * scale;

    return { screenX, screenY, zCam, scale };
  }

  function drawSnowGround(cosY, sinY, cosX, sinX, fov, time) {
    const segments = 64;
    const upperRing = [];
    const lowerRing = [];
    const sideFaces = [];

    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const wave = 1 + 0.035 * Math.sin(angle * 3 + 0.7) + 0.018 * Math.sin(angle * 7 - 1.1);
      const radius = ISLAND_RADIUS * wave;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const topY = -1.235 + 0.018 * Math.sin(angle * 5);
      const top = project3D(x, topY, z, cosY, sinY, cosX, sinX, fov);
      const bottom = project3D(x * 0.985, -1.49, z * 0.985, cosY, sinY, cosX, sinX, fov);
      upperRing.push(top);
      lowerRing.push(bottom);
    }

    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      const points = [upperRing[i], upperRing[next], lowerRing[next], lowerRing[i]];
      if (points.some((point) => !point)) continue;
      const depth = points.reduce((sum, point) => sum + point.zCam, 0) / points.length;
      sideFaces.push({ points, depth, index: i });
    }

    sideFaces.sort((a, b) => b.depth - a.depth);
    ctx.save();
    ctx.shadowBlur = 0;
    for (const face of sideFaces) {
      const [a, b, c, d] = face.points;
      const angle = ((face.index + 0.5) / segments) * Math.PI * 2;
      const cameraFacing = Math.sin(angle + cam.rotY) < 0;
      ctx.beginPath();
      ctx.moveTo(a.screenX, a.screenY);
      ctx.lineTo(b.screenX, b.screenY);
      ctx.lineTo(c.screenX, c.screenY);
      ctx.lineTo(d.screenX, d.screenY);
      ctx.closePath();
      ctx.fillStyle = cameraFacing ? "#023373" : "#025373";
      ctx.fill();
      ctx.strokeStyle = cameraFacing ? "rgba(2, 40, 89, 0.45)" : "rgba(244, 247, 251, 0.22)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const visibleTop = upperRing.filter(Boolean);
    if (visibleTop.length === segments) {
      const center = project3D(0, -1.235, 0, cosY, sinY, cosX, sinX, fov);
      ctx.beginPath();
      ctx.moveTo(visibleTop[0].screenX, visibleTop[0].screenY);
      for (let i = 1; i < visibleTop.length; i++) {
        ctx.lineTo(visibleTop[i].screenX, visibleTop[i].screenY);
      }
      ctx.closePath();
      if (center) {
        const topGradient = ctx.createRadialGradient(
          center.screenX, center.screenY - 18, 4,
          center.screenX, center.screenY, Math.max(30, center.scale * ISLAND_RADIUS)
        );
        topGradient.addColorStop(0, "#F4F7FB");
        topGradient.addColorStop(0.72, "#E8F0F8");
        topGradient.addColorStop(1, "#B8CFE6");
        ctx.fillStyle = topGradient;
      } else {
        ctx.fillStyle = "#E8F0F8";
      }
      ctx.fill();
      ctx.strokeStyle = "rgba(244, 247, 251, 0.85)";
      ctx.lineWidth = 2;
      ctx.stroke();

      const treeBase = project3D(0, -1.19, 0, cosY, sinY, cosX, sinX, fov);
      if (treeBase) {
        const shadowRadius = treeBase.scale * 0.9;
        const shadow = ctx.createRadialGradient(
          treeBase.screenX + treeBase.scale * 0.18, treeBase.screenY + 5, 2,
          treeBase.screenX + treeBase.scale * 0.18, treeBase.screenY + 5, shadowRadius
        );
        shadow.addColorStop(0, "rgba(2, 40, 89, 0.38)");
        shadow.addColorStop(1, "rgba(2, 40, 89, 0)");
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.ellipse(treeBase.screenX + treeBase.scale * 0.18, treeBase.screenY + 5, shadowRadius, shadowRadius * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const detail of groundDetails) {
        const point = project3D(detail.x, detail.y, detail.z, cosY, sinY, cosX, sinX, fov);
        if (!point) continue;
        const twinkle = 0.35 + (0.5 + 0.5 * Math.sin(time * 2.4 + detail.phase)) * 0.65;
        ctx.fillStyle = `rgba(244, 247, 251, ${twinkle.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(point.screenX, point.screenY, Math.max(0.8, point.scale * 0.008), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function draw3DGiftBox(gift, cosY, sinY, cosX, sinX, fov) {
    const half = gift.size;
    const boxHeight = gift.size * 1.35;
    const cosRotation = Math.cos(gift.rot);
    const sinRotation = Math.sin(gift.rot);
    const projectCorner = (x, y, z) => project3D(
      gift.x + x * cosRotation - z * sinRotation,
      gift.y + y,
      gift.z + z * cosRotation + x * sinRotation,
      cosY, sinY, cosX, sinX, fov
    );
    const bottom = [
      projectCorner(-half, 0, -half),
      projectCorner(half, 0, -half),
      projectCorner(half, 0, half),
      projectCorner(-half, 0, half)
    ];
    const top = [
      projectCorner(-half, boxHeight, -half),
      projectCorner(half, boxHeight, -half),
      projectCorner(half, boxHeight, half),
      projectCorner(-half, boxHeight, half)
    ];
    if (bottom.concat(top).some((point) => !point)) {
      gift.screenHit = null;
      return;
    }

    const center = project3D(gift.x, gift.y + boxHeight * 0.55, gift.z, cosY, sinY, cosX, sinX, fov);
    const shadowCenter = project3D(gift.x, gift.y + 0.015, gift.z, cosY, sinY, cosX, sinX, fov);
    if (!center || !shadowCenter) {
      gift.screenHit = null;
      return;
    }
    gift.screenHit = {
      x: center.screenX,
      y: center.screenY,
      radius: Math.max(width <= 480 ? 24 : 14, center.scale * half * 1.65),
      z: center.zCam
    };

    ctx.save();
    ctx.shadowBlur = 0;
    const shadowRadius = shadowCenter.scale * half * 1.8;
    const shadow = ctx.createRadialGradient(
      shadowCenter.screenX, shadowCenter.screenY + 2, 1,
      shadowCenter.screenX, shadowCenter.screenY + 2, shadowRadius
    );
    shadow.addColorStop(0, "rgba(2, 40, 89, 0.38)");
    shadow.addColorStop(1, "rgba(2, 40, 89, 0)");
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(shadowCenter.screenX, shadowCenter.screenY + 2, shadowRadius, shadowRadius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    const faces = [
      { points: [top[0], top[1], top[2], top[3]], surface: "top", color: gift.type === "public" ? "#F29580" : "#023373" },
      { points: [bottom[0], bottom[1], top[1], top[0]], surface: "z-negative", color: gift.type === "public" ? "#D97762" : "#023373" },
      { points: [bottom[1], bottom[2], top[2], top[1]], surface: "x-positive", color: gift.type === "public" ? "#F29580" : "#025373" },
      { points: [bottom[2], bottom[3], top[3], top[2]], surface: "z-positive", color: gift.type === "public" ? "#D97762" : "#022859" },
      { points: [bottom[3], bottom[0], top[0], top[3]], surface: "x-negative", color: gift.type === "public" ? "#F29580" : "#025373" },
      { points: [bottom[0], bottom[1], bottom[2], bottom[3]], surface: "bottom", color: "#022859" }
    ].map((face) => ({
      ...face,
      depth: face.points.reduce((sum, point) => sum + point.zCam, 0) / face.points.length
    }));

    faces.sort((a, b) => b.depth - a.depth);
    let labelFace = null;
    let nearestDepth = Infinity;
    for (const face of faces) {
      ctx.beginPath();
      ctx.moveTo(face.points[0].screenX, face.points[0].screenY);
      for (let i = 1; i < face.points.length; i++) {
        ctx.lineTo(face.points[i].screenX, face.points[i].screenY);
      }
      ctx.closePath();
      ctx.fillStyle = face.color;
      ctx.fill();
      ctx.strokeStyle = gift.type === "secret" ? "#F2D06B" : "rgba(2, 40, 89, 0.75)";
      ctx.lineWidth = gift.type === "secret" ? 1.5 : 1;
      ctx.stroke();
      if (face.surface !== "top" && face.surface !== "bottom" && face.depth < nearestDepth) {
        nearestDepth = face.depth;
        labelFace = face;
      }
    }

    const ribbonColor = "#F2D06B";
    const ribbonHalfWidth = half * 0.12;
    const topRibbons = [
      [
        projectCorner(-half, boxHeight + 0.002, -ribbonHalfWidth),
        projectCorner(half, boxHeight + 0.002, -ribbonHalfWidth),
        projectCorner(half, boxHeight + 0.002, ribbonHalfWidth),
        projectCorner(-half, boxHeight + 0.002, ribbonHalfWidth)
      ],
      [
        projectCorner(-ribbonHalfWidth, boxHeight + 0.002, -half),
        projectCorner(ribbonHalfWidth, boxHeight + 0.002, -half),
        projectCorner(ribbonHalfWidth, boxHeight + 0.002, half),
        projectCorner(-ribbonHalfWidth, boxHeight + 0.002, half)
      ]
    ];
    ctx.fillStyle = ribbonColor;
    for (const ribbon of topRibbons) {
      if (ribbon.some((point) => !point)) continue;
      ctx.beginPath();
      ctx.moveTo(ribbon[0].screenX, ribbon[0].screenY);
      for (let i = 1; i < ribbon.length; i++) ctx.lineTo(ribbon[i].screenX, ribbon[i].screenY);
      ctx.closePath();
      ctx.fill();
    }

    const verticalRibbons = [
      { surface: "z-negative", points: [projectCorner(-ribbonHalfWidth, 0, -half), projectCorner(ribbonHalfWidth, 0, -half), projectCorner(ribbonHalfWidth, boxHeight, -half), projectCorner(-ribbonHalfWidth, boxHeight, -half)] },
      { surface: "x-positive", points: [projectCorner(half, 0, -ribbonHalfWidth), projectCorner(half, 0, ribbonHalfWidth), projectCorner(half, boxHeight, ribbonHalfWidth), projectCorner(half, boxHeight, -ribbonHalfWidth)] },
      { surface: "z-positive", points: [projectCorner(-ribbonHalfWidth, 0, half), projectCorner(ribbonHalfWidth, 0, half), projectCorner(ribbonHalfWidth, boxHeight, half), projectCorner(-ribbonHalfWidth, boxHeight, half)] },
      { surface: "x-negative", points: [projectCorner(-half, 0, -ribbonHalfWidth), projectCorner(-half, 0, ribbonHalfWidth), projectCorner(-half, boxHeight, ribbonHalfWidth), projectCorner(-half, boxHeight, -ribbonHalfWidth)] }
    ];
    for (const ribbon of verticalRibbons) {
      const surface = faces.find((face) => face.surface === ribbon.surface);
      if (!surface || surface.depth > center.zCam) continue;
      const points = ribbon.points;
      if (points.some((point) => !point)) continue;
      ctx.beginPath();
      ctx.moveTo(points[0].screenX, points[0].screenY);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].screenX, points[i].screenY);
      ctx.closePath();
      ctx.fill();
    }

    if (labelFace) {
      const points = labelFace.points;
      const left = points[3];
      const right = points[2];
      const labelX = points.reduce((sum, point) => sum + point.screenX, 0) / points.length;
      const labelY = points.reduce((sum, point) => sum + point.screenY, 0) / points.length;
      const edgeX = right.screenX - left.screenX;
      const edgeY = right.screenY - left.screenY;
      ctx.save();
      ctx.translate(labelX, labelY);
      ctx.rotate(Math.atan2(edgeY, edgeX));
      ctx.fillStyle = gift.type === "public" ? "#022859" : "#F2D06B";
      ctx.font = `700 ${Math.max(7, center.scale * half * 0.68)}px "SF Mono", Consolas, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(gift.label, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

// 4 Người tuyết di chuyển qua lại quanh khoảng trống giữa cây thông và các hộp quà
  const snowmen3D = [
    { baseAngle: 0.88,  swing: 0.34, radius: 1.32, speed: 0.75, phase: 0.0, scale: 1.7, hatColor: "#D9534F" },
    { baseAngle: 2.52,  swing: 0.36, radius: 1.34, speed: 0.68, phase: 1.7, scale: 1.5, hatColor: "#025373" },
    { baseAngle: 4.08,  swing: 0.32, radius: 1.32, speed: 0.82, phase: 3.1, scale: 1.8, hatColor: "#D9534F" },
    { baseAngle: 5.65,  swing: 0.35, radius: 1.34, speed: 0.72, phase: 4.6, scale: 1.4, hatColor: "#025373" }
  ];

  function getSnowmanState(sm, time) {
    const t = time * sm.speed + sm.phase;
    const angle = sm.baseAngle + Math.sin(t) * sm.swing;
    // Đạo hàm sin(t) cho biết hướng di chuyển tiến/lùi trên cung tròn để quay mặt người tuyết theo hướng đi
    const dir = Math.cos(t) >= 0 ? 1 : -1;
    const facing = angle + (dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    const bobY = Math.abs(Math.sin(time * 5.2 + sm.phase)) * 0.022;
    return {
      x: Math.cos(angle) * sm.radius,
      y: -1.22 + bobY,
      z: Math.sin(angle) * sm.radius,
      facing,
      waddle: Math.sin(time * 5.2 + sm.phase) * 0.14
    };
  }

  function draw3DSnowman(sm, state, cosY, sinY, cosX, sinX, fov) {
    const s = sm.scale;
    const cF = Math.cos(state.facing);
    const sF = Math.sin(state.facing);

    // Chuyển tọa độ cục bộ của người tuyết (z+ là phía trước mặt, x+ là bên phải) sang thế giới 3D
    const toWorld = (lx, ly, lz) => {
      // Lắc lư nhẹ theo nhịp bước
      const wx = lx * Math.cos(state.waddle) - ly * Math.sin(state.waddle);
      const wy = lx * Math.sin(state.waddle) + ly * Math.cos(state.waddle);
      return project3D(
        state.x + wx * cF + lz * sF,
        state.y + wy,
        state.z - wx * sF + lz * cF,
        cosY, sinY, cosX, sinX, fov
      );
    };

    const rBot = 0.105 * s;
    const rMid = 0.078 * s;
    const rHead = 0.056 * s;

    const pShadow = project3D(state.x, -1.215, state.z, cosY, sinY, cosX, sinX, fov);
    const pBot = toWorld(0, rBot * 0.92, 0);
    const pMid = toWorld(0, rBot * 1.75 + rMid * 0.85, 0);
    const pHead = toWorld(0, rBot * 1.75 + rMid * 1.65 + rHead * 0.85, 0);
    if (!pBot || !pMid || !pHead) return;

    ctx.save();
    ctx.shadowBlur = 0;

    // 1. Bóng đổ trên mặt tuyết
    if (pShadow) {
      const shR = pShadow.scale * rBot * 1.45;
      const shGrad = ctx.createRadialGradient(pShadow.screenX, pShadow.screenY + 2, 1, pShadow.screenX, pShadow.screenY + 2, shR);
      shGrad.addColorStop(0, "rgba(2, 40, 89, 0.35)");
      shGrad.addColorStop(1, "rgba(2, 40, 89, 0)");
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.ellipse(pShadow.screenX, pShadow.screenY + 2, shR, shR * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hàm vẽ khối cầu tuyết trắng đổ bóng 3D
    const drawSnowBall = (proj, radius) => {
      const pxR = Math.max(3, proj.scale * radius);
      const grad = ctx.createRadialGradient(
        proj.screenX - pxR * 0.3, proj.screenY - pxR * 0.3, pxR * 0.12,
        proj.screenX, proj.screenY, pxR
      );
      grad.addColorStop(0, "#FFFFFF");
      grad.addColorStop(0.68, "#E6F0FA");
      grad.addColorStop(1, "#9CB8D4");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(proj.screenX, proj.screenY, pxR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(2, 51, 115, 0.25)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    };

    // 2. Hai tay bằng 2 nhánh cây khô (vẽ nhánh ở xa trước, thân ở giữa, nhánh gần sau)
    const armY = rBot * 1.75 + rMid * 1.05;
    const arms = [
      {
        side: -1,
        shoulder: toWorld(-rMid * 0.85, armY, 0),
        elbow: toWorld(-rMid * 2.15, armY + 0.045 * s, 0.03 * s),
        twig1: toWorld(-rMid * 2.55, armY + 0.085 * s, 0.04 * s),
        twig2: toWorld(-rMid * 2.48, armY + 0.015 * s, 0.05 * s)
      },
      {
        side: 1,
        shoulder: toWorld(rMid * 0.85, armY, 0),
        elbow: toWorld(rMid * 2.15, armY + 0.045 * s, 0.03 * s),
        twig1: toWorld(rMid * 2.55, armY + 0.085 * s, 0.04 * s),
        twig2: toWorld(rMid * 2.48, armY + 0.015 * s, 0.05 * s)
      }
    ].filter((a) => a.shoulder && a.elbow && a.twig1 && a.twig2)
     .sort((a, b) => b.elbow.zCam - a.elbow.zCam);

    const drawBranch = (arm) => {
      ctx.strokeStyle = "#5C3A21";
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(1.4, arm.shoulder.scale * 0.013 * s);
      ctx.beginPath();
      ctx.moveTo(arm.shoulder.screenX, arm.shoulder.screenY);
      ctx.lineTo(arm.elbow.screenX, arm.elbow.screenY);
      ctx.lineTo(arm.twig1.screenX, arm.twig1.screenY);
      ctx.moveTo(arm.elbow.screenX, arm.elbow.screenY);
      ctx.lineTo(arm.twig2.screenX, arm.twig2.screenY);
      ctx.stroke();
    };

    if (arms[0] && arms[0].elbow.zCam > pMid.zCam) drawBranch(arms[0]);

    // 3. Thân 3 khối cầu tuyết
    drawSnowBall(pBot, rBot);
    drawSnowBall(pMid, rMid);
    drawSnowBall(pHead, rHead);

    // Vẽ nhánh tay phía trước thân
    for (const arm of arms) {
      if (arm.elbow.zCam <= pMid.zCam) drawBranch(arm);
    }

    // 4. Mắt than đen & Mũi cà rốt cam 3D (chỉ vẽ rõ khi mặt hướng về phía camera)
    const headBaseY = rBot * 1.75 + rMid * 1.65 + rHead * 0.85;
    const eyeL = toWorld(-rHead * 0.36, headBaseY + rHead * 0.22, rHead * 0.92);
    const eyeR = toWorld(rHead * 0.36, headBaseY + rHead * 0.22, rHead * 0.92);
    const noseBase = toWorld(0, headBaseY + rHead * 0.02, rHead * 0.95);
    const noseTip = toWorld(0, headBaseY - rHead * 0.04, rHead * 1.75);

    ctx.fillStyle = "#0A1128";
    [eyeL, eyeR].forEach((eye) => {
      if (eye && eye.zCam < pHead.zCam + 0.02) {
        ctx.beginPath();
        ctx.arc(eye.screenX, eye.screenY, Math.max(1.2, eye.scale * 0.011 * s), 0, Math.PI * 2);
        ctx.fill();
      }
    });

    if (noseBase && noseTip && noseBase.zCam < pHead.zCam + 0.03) {
      const dx = noseTip.screenX - noseBase.screenX;
      const dy = noseTip.screenY - noseBase.screenY;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * Math.max(1.6, noseBase.scale * 0.014 * s);
      const ny = (dx / len) * Math.max(1.6, noseBase.scale * 0.014 * s);

      ctx.fillStyle = "#F27D3D";
      ctx.beginPath();
      ctx.moveTo(noseBase.screenX + nx, noseBase.screenY + ny);
      ctx.lineTo(noseBase.screenX - nx, noseBase.screenY - ny);
      ctx.lineTo(noseTip.screenX, noseTip.screenY);
      ctx.closePath();
      ctx.fill();
    }

    // 5. Mũ chóp nhọn trên đầu
    const hatBaseY = headBaseY + rHead * 0.82;
    const hatTip = toWorld(-0.015 * s, hatBaseY + 0.115 * s, -0.01 * s);
    const hatLeft = toWorld(-rHead * 0.95, hatBaseY, 0);
    const hatRight = toWorld(rHead * 0.95, hatBaseY, 0);
    const hatCenter = toWorld(0, hatBaseY, 0);

    if (hatTip && hatLeft && hatRight && hatCenter) {
      ctx.fillStyle = sm.hatColor;
      ctx.beginPath();
      ctx.moveTo(hatLeft.screenX, hatLeft.screenY);
      ctx.lineTo(hatTip.screenX, hatTip.screenY);
      ctx.lineTo(hatRight.screenX, hatRight.screenY);
      ctx.closePath();
      ctx.fill();

      // Viền vành mũ & quả bông chóp mũ
      ctx.strokeStyle = "#F2D06B";
      ctx.lineWidth = Math.max(1.5, hatCenter.scale * 0.016 * s);
      ctx.beginPath();
      ctx.moveTo(hatLeft.screenX, hatLeft.screenY);
      ctx.lineTo(hatRight.screenX, hatRight.screenY);
      ctx.stroke();

      ctx.fillStyle = "#F4F7FB";
      ctx.beginPath();
      ctx.arc(hatTip.screenX, hatTip.screenY, Math.max(1.6, hatTip.scale * 0.015 * s), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawStarOverdrive(hit, time) {
    if (!hit) return;
    const pulse = 0.55 + 0.45 * Math.sin(time * 18);
    const radius = hit.radius * (1.3 + pulse * 0.3);
    ctx.save();
    ctx.globalAlpha = 0.45 + pulse * 0.4;
    ctx.strokeStyle = "#F2D06B";
    ctx.fillStyle = "#F2D06B";
    ctx.shadowColor = "#F2D06B";
    ctx.shadowBlur = 28 + pulse * 24;
    ctx.lineWidth = 2 + pulse * 2;
    for (let ray = 0; ray < 12; ray++) {
      const angle = (ray / 12) * Math.PI * 2 + time * 0.7;
      const inner = hit.radius * 0.72;
      const outer = radius * (ray % 2 === 0 ? 1.55 : 1.25);
      ctx.beginPath();
      ctx.moveTo(hit.x + Math.cos(angle) * inner, hit.y + Math.sin(angle) * inner);
      ctx.lineTo(hit.x + Math.cos(angle) * outer, hit.y + Math.sin(angle) * outer);
      ctx.stroke();
    }
    const halo = ctx.createRadialGradient(hit.x, hit.y, 1, hit.x, hit.y, radius);
    halo.addColorStop(0, "rgba(242, 208, 107, 0.52)");
    halo.addColorStop(1, "rgba(242, 208, 107, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(hit.x, hit.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, width, height);
    ctx.shadowBlur = 0;

    // Làm mượt chuyển động tiến/lùi camera
    cam.distance += (cam.targetDist - cam.distance) * 0.12;
    if (introState === "ACTIVE" && cam.autoSpin && !cam.isDragging) {
      cam.rotY += 0.0075;
    }

    const cosY = Math.cos(cam.rotY);
    const sinY = Math.sin(cam.rotY);
    const cosX = Math.cos(cam.rotX);
    const sinX = Math.sin(cam.rotX);

    // Tự điều chỉnh FOV chuẩn cho cả màn hình dọc điện thoại lẫn màn hình ngang PC
    const fov = Math.min(width * 0.85, height * 0.68);
    const renderList = [];
    const now = performance.now();
    const time = now * 0.001;
    updateIntro(now);
    introScale = introState === "BLOOMING" ? easeOutBack(introProgress) : 1;
    if (introState === "BLOOMING") introRotation = introProgress * 0.22;
    introRotationCos = Math.cos(introRotation);
    introRotationSin = Math.sin(introRotation);
    if ((introState === "BLOOMING" && introProgress >= 0.5) || introState === "ACTIVE") {
      if (!hudRevealed) {
        document.querySelectorAll(".hud-top, .camera-controls").forEach((element) => {
          element.classList.remove("hud-hidden");
        });
        hudRevealed = true;
      }
    }
    snowSwirl *= 0.988;
    const starOverdrive = now < starOverdriveUntil;
    const starPulse = starOverdrive ? Math.sin(time * 18) : 0;
    const starProjection = project3D(0, 1.24, 0, cosY, sinY, cosX, sinX, fov);
    starScreenHit = starProjection
      ? {
        x: starProjection.screenX,
        y: starProjection.screenY,
        radius: Math.max(width <= 480 ? 30 : 20, starProjection.scale * 0.24),
        z: starProjection.zCam
      }
      : null;

    if (introState === "BLOOMING" || introState === "ACTIVE") {
      drawSnowGround(cosY, sinY, cosX, sinX, fov, time);
    }

    const backProps = [];
    const frontProps = [];

    for (let giftIndex = 0; giftIndex < giftBoxes3D.length; giftIndex++) {
      const gift = giftBoxes3D[giftIndex];
      if (introState !== "ACTIVE") gift.screenHit = null;
      let renderedGift = gift;
      if (introState === "BLOOMING") {
        const progress = easeOutBack(getBloomProgress(0.5, giftIndex, 0.025));
        if (progress === 0) continue;
        renderedGift = {
          ...gift,
          x: gift.x * progress,
          y: 0.15 + (gift.y - 0.15) * progress,
          z: gift.z * progress,
          size: gift.size * progress,
          screenHit: null
        };
      }
      const center = project3D(renderedGift.x, renderedGift.y + renderedGift.size * 0.68, renderedGift.z, cosY, sinY, cosX, sinX, fov);
      if (!center) {
        renderedGift.screenHit = null;
      } else {
        const entry = { kind: "gift", gift: renderedGift, depth: center.zCam };
        if (center.zCam > cam.distance) backProps.push(entry);
        else frontProps.push(entry);
      }
    }

    for (let snowmanIndex = 0; snowmanIndex < snowmen3D.length; snowmanIndex++) {
      const sm = snowmen3D[snowmanIndex];
      let renderedSnowman = sm;
      let state = getSnowmanState(sm, time);
      if (introState === "BLOOMING") {
        const progress = easeOutBack(getBloomProgress(0.57, snowmanIndex, 0.08));
        if (progress === 0) continue;
        renderedSnowman = { ...sm, scale: sm.scale * progress };
        state = {
          ...state,
          x: state.x * progress,
          y: 0.15 + (state.y - 0.15) * progress,
          z: state.z * progress
        };
      }
      const center = project3D(state.x, state.y + 0.16 * renderedSnowman.scale, state.z, cosY, sinY, cosX, sinX, fov);
      if (!center) continue;
      const entry = { kind: "snowman", sm: renderedSnowman, state, depth: center.zCam };
      if (center.zCam > cam.distance) backProps.push(entry);
      else frontProps.push(entry);
    }

    backProps.sort((a, b) => b.depth - a.depth);
    if (introState === "BLOOMING" || introState === "ACTIVE") {
      for (const item of backProps) {
        if (item.kind === "gift") draw3DGiftBox(item.gift, cosY, sinY, cosX, sinX, fov);
        else draw3DSnowman(item.sm, item.state, cosY, sinY, cosX, sinX, fov);
      }
    }

    // 1. Tính toán vị trí tuyết 3D
    for (let i = 0; i < snowParticles.length; i++) {
      const p = snowParticles[i];
      if (introState === "DRIFTING") {
        p.y -= p.speedY * 0.3;
        p.x += Math.sin(time * 0.7 + p.driftPhase) * 0.002;
        p.z += Math.cos(time * 0.6 + p.driftPhase) * 0.002;
        if (p.y < -2.8) {
          const angle = Math.random() * Math.PI * 2;
          const radius = getIntroSnowRadius() * Math.sqrt(Math.random());
          p.x = Math.cos(angle) * radius;
          p.z = Math.sin(angle) * radius;
          p.y = 3;
        }
      } else if (introState === "BLOOMING") {
        p.y -= p.speedY * introProgress;
      } else if (introState === "ACTIVE") {
        if (snowSwirl > 0.02) {
          const angle = snowSwirl * 0.16;
          const cosAngle = Math.cos(angle);
          const sinAngle = Math.sin(angle);
          const rotatedX = p.x * cosAngle - p.z * sinAngle;
          p.z = p.z * cosAngle + p.x * sinAngle;
          p.x = rotatedX;
          p.y += snowSwirl * 0.028;
        }
        p.y -= p.speedY;
        if (p.y < -1.2) {
          const angle = Math.random() * Math.PI * 2;
          const radius = ISLAND_RADIUS * Math.sqrt(Math.random());
          p.x = Math.cos(angle) * radius;
          p.z = Math.sin(angle) * radius;
          p.y = 2.2;
        }
      }

      const driftAmplitude = 0.15 + snowSwirl * 0.12;
      const wx = p.x + Math.sin(time + p.driftPhase) * driftAmplitude;
      if (introState === "ACTIVE" && wx * wx + p.z * p.z > ISLAND_RADIUS * ISLAND_RADIUS) continue;

      const proj = project3D(wx, p.y, p.z, cosY, sinY, cosX, sinX, fov);
      if (!proj) continue;

      const alpha = Math.max(0.15, Math.min(0.95, (1.8 / proj.zCam) * (1 + snowSwirl * 0.45)));
      const nearVortexCore = introState === "VORTEX" && Math.hypot(p.x, p.y - 0.15, p.z) < 0.72;
      renderList.push({
        x: proj.screenX,
        y: proj.screenY,
        z: proj.zCam,
        char: nearVortexCore ? (i % 3 === 0 ? "@" : i % 3 === 1 ? "#" : "✦") : p.char,
        color: nearVortexCore ? "#F2D06B" : `rgba(244, 247, 251, ${alpha.toFixed(2)})`,
        size: Math.max(9, Math.min(nearVortexCore ? 22 : 18, proj.scale * (nearVortexCore ? 0.064 : 0.048))),
        glow: nearVortexCore,
        shadowBlur: nearVortexCore ? 16 : 0
      });
    }

    if (introState === "VORTEX" && introProgress >= 0.45) {
      const core = project3D(0, 0.15, 0, cosY, sinY, cosX, sinX, fov);
      if (core) {
        renderList.push({
          x: core.screenX,
          y: core.screenY,
          z: core.zCam - 0.001,
          char: "✦",
          color: "#F2D06B",
          size: 18 + introProgress * 24,
          alpha: 0.45 + introProgress * 0.45,
          glow: true,
          shadowBlur: 34
        });
      }
    }

    if (introState === "ACTIVE") updateShootingStars(now, renderList, cosY, sinY, cosX, sinX, fov);

    // 2. Tính toán từng điểm của cây thông xoắn ốc 3D & đổ bóng chiều sâu
    // Nguồn sáng đặt lệch phía trước trên bên phải
    const lightDir = { x: 0.45, y: 0.65, z: 0.62 };

    if (introState === "BLOOMING" || introState === "ACTIVE") for (let i = 0; i < treePoints.length; i++) {
      const pt = treePoints[i];
      const proj = project3D(pt.x, pt.y, pt.z, cosY, sinY, cosX, sinX, fov);
      if (!proj) {
        if (pt.type === "wish_star") pt.screenHit = null;
        continue;
      }

      // Xoay pháp tuyến theo góc Y của cây để ánh sáng đổ bóng động khi xoay
      const rnx = pt.nx * cosY - pt.nz * sinY;
      const rnz = pt.nz * cosY + pt.nx * sinY;
      const dotLight = rnx * lightDir.x + pt.ny * lightDir.y + rnz * lightDir.z;

      // Kết hợp ánh sáng bề mặt + độ sâu Z-buffer để chọn ký tự và màu
      const depthFactor = Math.max(0, Math.min(1, (cam.distance + 1.2 - proj.zCam) / 2.4));
      const lum = Math.max(0.05, Math.min(0.98, (dotLight + 1) * 0.35 + depthFactor * 0.45));

// Nháy LED luân phiên 3 nhóm đuổi nhau theo nhịp mượt mà
      let ledGlow = 0;
      if (blinkEnabled && pt.blinkIndex >= 0) {
        const group = pt.blinkIndex % 3;
        const wave = Math.sin(time * 4.2 - group * ((Math.PI * 2) / 3));
        ledGlow = Math.max(0, wave); // 0 -> 1 mượt mà
      }

      let char = ".";
      let color = "#025373";
      let glow = false;
      let sizeMult = 0.046;
      let shadowBlur = 0;
      let pointAlpha = 1;

if (pt.type === "star") {
        char = starOverdrive ? (starPulse > 0 ? "★" : "✦") : (lum > 0.55 ? "★" : "*");
        color = "#F2D06B";
        glow = pt.starCore === true;
        sizeMult = starOverdrive ? 0.058 * (1.25 + 0.18 * starPulse) : 0.058;
        shadowBlur = pt.starCore ? (starOverdrive ? 42 : 10) : 0;
      } else if (pt.type === "wish_star") {
        const pulse = 0.5 + 0.5 * Math.sin(time * 2.8 + pt.phase);
        char = pulse > 0.52 ? "★" : "✦";
        color = pulse > 0.5 ? "#F2D06B" : "#F29580";
        sizeMult = 0.085 + pulse * 0.015;
        pointAlpha = 0.92 + pulse * 0.08;
        glow = true;
        shadowBlur = 12 + pulse * 8;
      } else if (pt.type === "ornament_coral") {
        char = "@";
        color = "#F29580";
        sizeMult = 0.055;
      } else if (pt.type === "ornament_gold") {
        char = "O";
        color = "#F2D06B";
        sizeMult = 0.054;
      } else if (pt.type === "core") {
        char = lum > 0.5 ? "+" : ":";
        color = `rgba(2, 83, 115, ${(0.28 + depthFactor * 0.35).toFixed(2)})`;
        sizeMult = 0.042;
      } else if (pt.type === "base") {
        char = lum > 0.55 ? "=" : "-";
        color = depthFactor > 0.5 ? "#F2D06B" : "#025373";
      } else if (pt.type === "inner") {
        const idx = Math.floor(lum * (SHADE_CHARS.length - 2));
        char = SHADE_CHARS[idx];
        color = depthFactor > 0.52 ? "#0A4D38" : "#025373"; // Xanh thông trầm tạo chiều sâu lõi cây
      } else {
        // Dải xoắn ốc chính: đổ bóng chi tiết theo lum & depth
        const idx = Math.min(SHADE_CHARS.length - 1, Math.floor(lum * SHADE_CHARS.length));
        char = SHADE_CHARS[idx];
        if (lum > 0.72) {
          color = "#27C286"; // Xanh ngọc sáng bắt ánh đèn trên cạnh dải xoắn
        } else if (lum > 0.48) {
          color = "#0F8A5F"; // Xanh lá thông trung gian đậm nét trên nền tuyết
        } else {
          color = "#025373"; // Xanh cổ vịt vùng khuất sáng đồng bộ viền hệ thống
        }
      }

      const basePointSize = pt.type === "wish_star"
        ? Math.max(14, Math.min(28, proj.scale * sizeMult))
        : Math.max(8, Math.min(24, proj.scale * sizeMult));
      const pointSize = pt.type === "wish_star" ? basePointSize * 2.5 : basePointSize;
      const point = {
        x: proj.screenX,
        y: proj.screenY,
        z: proj.zCam,
        char,
        color,
        size: pointSize,
        alpha: pointAlpha,
        glow,
        shadowBlur
      };
      if (pt.type === "wish_star") {
        pt.screenHit = proj.zCam < cam.distance + 0.3
          ? {
            x: proj.screenX,
            y: proj.screenY,
            radius: Math.max(width <= 480 ? 26 : 14, pointSize * 0.85),
            z: proj.zCam
          }
          : null;
      }
      renderList.push(point);
      if (pt.type === "wish_star") {
        const wishT = Math.max(0.18, Math.min(0.85, (pt.y + 1.15) / 2.25));
        const wishAngle = Math.atan2(pt.z, pt.x);
        for (let trailIndex = 0; trailIndex < WISH_COMET_TRAIL_COUNT; trailIndex++) {
          const trailDistance = (trailIndex + 1) / (WISH_COMET_TRAIL_COUNT + 1);
          const trailT = Math.max(0.08, wishT - trailDistance * 0.12);
          const trailAngle = wishAngle - (wishT - trailT) * 5.5 * Math.PI * 2;
          const trailRadius = Math.pow(1 - trailT, 0.92) * 1.12 + 0.11;
          const trailPoint = project3D(
            Math.cos(trailAngle) * trailRadius,
            -1.15 + trailT * 2.25,
            Math.sin(trailAngle) * trailRadius,
            cosY, sinY, cosX, sinX, fov
          );
          if (!trailPoint) continue;

          renderList.push({
            x: trailPoint.screenX,
            y: trailPoint.screenY,
            z: trailPoint.zCam,
            char: SHOOTING_STAR_TRAIL_CHARS[trailIndex % SHOOTING_STAR_TRAIL_CHARS.length],
            color: `rgb(${Math.round(242 + 2 * trailDistance)}, ${Math.round(208 + 39 * trailDistance)}, ${Math.round(107 + 144 * trailDistance)})`,
            size: Math.max(9, pointSize * (0.6 - trailDistance * 0.3)),
            alpha: Math.min(1, pointAlpha * (0.95 - trailDistance * 0.55)),
            glow: false,
            shadowBlur: 0
          });
        }
      }
      if (ledGlow > 0.08) {
        renderList.push({
          x: proj.screenX,
          y: proj.screenY,
          z: proj.zCam - 0.001,
          isLedBulb: true,
          color: pt.blinkIndex % 2 === 0 ? "#0278ab" : "#F4F7FB",
          size: point.size * (0.95 + ledGlow * 0.55),
          alpha: ledGlow
        });
      }
    }

    // Sắp xếp Painter's Algorithm (xa vẽ trước, gần vẽ đè lên sau)
    renderList.sort((a, b) => b.z - a.z);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < renderList.length; i++) {
      const item = renderList[i];
      ctx.globalAlpha = item.alpha === undefined ? 1 : item.alpha;

      if (item.isLedBulb) {
        ctx.shadowBlur = 0;
        // Quầng sáng LED bên ngoài
        ctx.fillStyle = item.color;
        ctx.globalAlpha = item.alpha * 0.7;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.size * 1.3, 0, Math.PI * 2);
        ctx.fill();

        // Nhân bóng LED sáng rực bên trong
        ctx.globalAlpha = item.alpha;
        ctx.fillStyle = "#F4F7FB";
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.size * 0.34, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      ctx.font = `600 ${item.size.toFixed(1)}px "SF Mono", "Fira Code", Consolas, monospace`;
      ctx.fillStyle = item.color;
      if (item.glow) {
        ctx.shadowColor = item.color;
        ctx.shadowBlur = item.shadowBlur || 10;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fillText(item.char, item.x, item.y);
    }
    ctx.globalAlpha = 1;

    if (starOverdrive && introState === "ACTIVE") drawStarOverdrive(starScreenHit, time);

    frontProps.sort((a, b) => b.depth - a.depth);
    if (introState === "BLOOMING" || introState === "ACTIVE") {
      for (const item of frontProps) {
        if (item.kind === "gift") draw3DGiftBox(item.gift, cosY, sinY, cosX, sinX, fov);
        else draw3DSnowman(item.sm, item.state, cosY, sinY, cosX, sinX, fov);
      }
    }

    if (introState === "ACTIVE") drawWishRings(now, cosY, sinY, cosX, sinX, fov);
    requestAnimationFrame(render);
  }

  // --- SỰ KIỆN TƯƠNG TÁC CHUỘT & CẢM ỨNG (XOAY + TIẾN/LÙI PHÓNG TO THU NHỎ) ---
  function findCanvasHit(x, y) {
    const hits = [];
    if (starScreenHit) {
      const distance = Math.hypot(x - starScreenHit.x, y - starScreenHit.y);
      if (distance <= starScreenHit.radius) {
        hits.push({ type: "star", distance, z: starScreenHit.z });
      }
    }

    for (const wish of wishStars) {
      if (!wish.screenHit) continue;
      const distance = Math.hypot(x - wish.screenHit.x, y - wish.screenHit.y);
      if (distance <= wish.screenHit.radius) {
        hits.push({ type: "wish", wish, distance, z: wish.screenHit.z });
      }
    }

    for (const gift of giftBoxes3D) {
      if (!gift.screenHit) continue;
      const distance = Math.hypot(x - gift.screenHit.x, y - gift.screenHit.y);
      if (distance <= gift.screenHit.radius) {
        hits.push({ type: "gift", gift, distance, z: gift.screenHit.z });
      }
    }

    hits.sort((a, b) => a.z - b.z || a.distance - b.distance);
    return hits.length ? hits[0] : null;
  }

  function updateCanvasCursor(x, y) {
    if (cam.isDragging) return;
    canvas.style.cursor = introState === "ACTIVE" && findCanvasHit(x, y) ? "pointer" : "grab";
  }

  function activateCanvasHit(x, y) {
    const hit = findCanvasHit(x, y);
    if (!hit) return;
    if (hit.type === "star") {
      starOverdriveUntil = performance.now() + 3000;
    } else if (hit.type === "wish") {
      showGiftMessage(hit.wish.sender, hit.wish.wishText, hit.wish.id, hit.wish.ownerId);
    } else if (hit.gift.type === "public") {
      showGiftMessage("", hit.gift.publicMessage);
    } else {
      showSecretGiftForm();
    }
  }

  function bindInteractions() {
    const interactionGuide = document.getElementById("interaction-guide");
    const interactionGuideToggle = document.getElementById("interaction-guide-toggle");
    if (interactionGuide && interactionGuideToggle) {
      interactionGuideToggle.addEventListener("click", () => {
        setInteractionGuideOpen(!interactionGuide.classList.contains("is-open"));
      });
      document.addEventListener("pointerdown", (event) => {
        if (
          introState === "ACTIVE" &&
          interactionGuide.classList.contains("is-open") &&
          !interactionGuide.contains(event.target)
        ) {
          setInteractionGuideOpen(false);
        }
      });
    }

    window.addEventListener("keydown", (event) => {
      if (event.code !== "Space" || event.repeat) return;
      if (gateScreen.style.display !== "none" || !giftModal.classList.contains("hidden")) return;
      if (introState !== "ACTIVE") return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      triggerSnowSwirl();
    });

    const isValidAcceleration = (acceleration) => (
      acceleration &&
      Number.isFinite(acceleration.x) &&
      Number.isFinite(acceleration.y) &&
      Number.isFinite(acceleration.z)
    );

    window.addEventListener("devicemotion", (event) => {
      if (introState !== "ACTIVE") return;
      const useLinearAcceleration = isValidAcceleration(event.acceleration);
      const acceleration = useLinearAcceleration
        ? event.acceleration
        : event.accelerationIncludingGravity;
      if (!isValidAcceleration(acceleration)) {
        lastMotionSample = null;
        lastMotionSource = null;
        return;
      }

      const source = useLinearAcceleration ? "linear" : "gravity";
      const sample = [acceleration.x, acceleration.y, acceleration.z];
      if (lastMotionSample && lastMotionSource === source) {
        const variation = Math.abs(sample[0] - lastMotionSample[0])
          + Math.abs(sample[1] - lastMotionSample[1])
          + Math.abs(sample[2] - lastMotionSample[2]);
        const now = performance.now();
        const threshold = useLinearAcceleration ? 12 : 18;
        if (variation > threshold && now - lastMotionTrigger >= 700) {
          lastMotionTrigger = now;
          triggerSnowSwirl();
        }
      }
      lastMotionSample = sample;
      lastMotionSource = source;
    });

    // Chuột kéo xoay
    canvas.addEventListener("mousedown", (e) => {
      if (performance.now() - lastTouchTime < 700) return;
      cam.isDragging = introState === "ACTIVE";
      cam.lastX = e.clientX;
      cam.lastY = e.clientY;
      pointerDown = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener("mousemove", (e) => {
      if (cam.isDragging) {
        const dx = e.clientX - cam.lastX;
        const dy = e.clientY - cam.lastY;
        cam.rotY += dx * 0.008;
        cam.rotX = Math.max(-0.55, Math.min(0.65, cam.rotX + dy * 0.006));
        cam.lastX = e.clientX;
        cam.lastY = e.clientY;
      }
      updateCanvasCursor(e.clientX, e.clientY);
    });

    window.addEventListener("mouseup", (e) => {
      if (performance.now() - lastTouchTime < 700) {
        pointerDown = null;
        cam.isDragging = false;
        return;
      }
      const clickDistance = pointerDown ? Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) : Infinity;
      if (introState === "DRIFTING" && pointerDown && clickDistance > 30) {
        beginVortex();
      } else if (introState === "ACTIVE" && pointerDown && clickDistance < 8) {
        activateCanvasHit(e.clientX, e.clientY);
      }
      pointerDown = null;
      cam.isDragging = false;
      updateCanvasCursor(e.clientX, e.clientY);
    });

    // Con lăn chuột: tiến lên / lùi lại trong không gian 3D
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (introState !== "ACTIVE") return;
      cam.targetDist = Math.max(1.8, Math.min(8.5, cam.targetDist + e.deltaY * 0.003));
    }, { passive: false });

    // Cảm ứng điện thoại: 1 ngón xoay, 2 ngón chụm/mở tiến lùi
    canvas.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) {
        cam.isDragging = introState === "ACTIVE";
        cam.lastX = e.touches[0].clientX;
        cam.lastY = e.touches[0].clientY;
        pointerDown = { x: cam.lastX, y: cam.lastY };
      } else if (e.touches.length === 2) {
        cam.isDragging = false;
        pointerDown = null;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        cam.pinchDist = Math.hypot(dx, dy);
      }
    }, { passive: true });

    canvas.addEventListener("touchmove", (e) => {
      if (introState !== "ACTIVE") return;
      if (e.touches.length === 1 && cam.isDragging) {
        const dx = e.touches[0].clientX - cam.lastX;
        const dy = e.touches[0].clientY - cam.lastY;
        cam.rotY += dx * 0.01;
        cam.rotX = Math.max(-0.55, Math.min(0.65, cam.rotX + dy * 0.007));
        cam.lastX = e.touches[0].clientX;
        cam.lastY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const newDist = Math.hypot(dx, dy);
        if (cam.pinchDist > 0) {
          const delta = (cam.pinchDist - newDist) * 0.014;
          cam.targetDist = Math.max(1.8, Math.min(8.5, cam.targetDist + delta));
        }
        cam.pinchDist = newDist;
      }
    }, { passive: true });

    canvas.addEventListener("touchend", (e) => {
      const touch = e.changedTouches && e.changedTouches[0];
      const clickDistance = pointerDown && touch
        ? Math.hypot(touch.clientX - pointerDown.x, touch.clientY - pointerDown.y)
        : Infinity;
      lastTouchTime = performance.now();
      if (introState === "DRIFTING" && pointerDown && touch && clickDistance > 30) {
        beginVortex();
      } else if (introState === "ACTIVE" && pointerDown && touch && clickDistance < 14) {
        activateCanvasHit(touch.clientX, touch.clientY);
      }
      pointerDown = null;
      cam.isDragging = false;
      cam.pinchDist = 0;
    });

    canvas.addEventListener("touchcancel", () => {
      pointerDown = null;
      cam.isDragging = false;
      cam.pinchDist = 0;
    });

    if (blinkButton) {
      blinkButton.addEventListener("click", () => {
        if (introState !== "ACTIVE") return;
        blinkEnabled = !blinkEnabled;
        blinkButton.setAttribute("aria-pressed", String(blinkEnabled));
        blinkButton.setAttribute("aria-label", blinkEnabled ? "Tắt đèn nhấp nháy" : "Bật đèn nhấp nháy");
        blinkButton.title = blinkEnabled ? "Tắt đèn nhấp nháy" : "Bật đèn nhấp nháy";
        blinkButton.classList.toggle("active", blinkEnabled);
        blinkButton.textContent = blinkEnabled ? "✧" : "✦";
      });
    }

    // Nút điều khiển tiến/lùi trên màn hình
    document.getElementById("btn-zoom-in").addEventListener("click", () => {
      if (introState !== "ACTIVE") return;
      cam.targetDist = Math.max(1.8, cam.targetDist - 0.55);
    });
    document.getElementById("btn-snow-swirl").addEventListener("click", triggerSnowSwirl);
    document.getElementById("btn-zoom-out").addEventListener("click", () => {
      if (introState !== "ACTIVE") return;
      cam.targetDist = Math.min(8.5, cam.targetDist + 0.55);
    });
    document.getElementById("btn-reset-cam").addEventListener("click", () => {
      if (introState !== "ACTIVE") return;
      cam.targetDist = 4.3;
      cam.rotX = 0.4;
    });
  }

  function init() {
    resize();
    buildSpiralTree();
    restoreWishStars();
    void loadPublicGreeting();
    startFirebaseWishSync();
    buildSnow();
    bindInteractions();
    window.addEventListener("resize", resize);
    requestAnimationFrame(render);
  }
  return { init, launchWishStar, deleteWish };
})();

function launchTreeScene() {
  mainStage.classList.remove("hidden");
  mainStage.setAttribute("aria-hidden", "false");
  document.querySelectorAll(".hud-top, .camera-controls").forEach((element) => {
    element.classList.add("hud-hidden");
  });
  AsciiTree3D.init();

  requestAnimationFrame(() => {
    gateScreen.classList.add("unlocked");
    mainStage.classList.add("visible");
  });

  setTimeout(() => {
    gateScreen.style.display = "none";
  }, 750);
}