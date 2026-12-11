const GATE_PASSCODE = "1030";

const gateScreen = document.getElementById("gate-screen");
const passcodeCard = document.getElementById("passcode-card");
const dots = Array.from(document.querySelectorAll("#pin-dots .dot"));
const gateStatus = document.getElementById("gate-status");
const mainStage = document.getElementById("main-stage");
const giftModal = document.getElementById("gift-modal");
const giftModalTitle = document.getElementById("gift-modal-title");
const giftModalContent = document.getElementById("gift-modal-content");

const SECRET_WISHES = [
  {
    iv: "WvhUZSg2w3UEYeJk",
    ciphertext: "tBcJ7eGcYyJiYlEy3S/meKApWEBr15YQqpFpd1BNE0uTk1Iee2VGiKZOjNsdGpD8GiVC7crzUfpOWc6dnlaac6gx6wm7haCfSfbNGyODmvDFFPCgCgt2iSkHXOuxTae/+ljjZc9a4QfJ9v5OkYdE/MEzrxjoOKxoGYMshE/b3uzLuSlpG00G17lEDIpjvoPTjszrANT5xtjBxYVtve5r/YM/hS+8aUJgZawzsN3eejMC7+bAVt94/PZj3KLyR+JFGKM="
  },
  {
    iv: "H6lCE2xgnForgCpJ",
    ciphertext: "yxfDw65PyxfRcmAaA2AZfrglXs3s4g6hw9OD3w8VV37uWrLL8+JMOv5GQF9BDBTUd+hRwsoYQZkPqV/VF4dvH36zgnnBjJL0YzFIUvZG+6mmwCtqHoPPhJQuJUM65whg0W+mDxH0/SokE5FeiPBS0BvNSWaHszOF11xOp3gNar7nmNgywK6Dw31ekKzKHdBzJsvPCacAbf5OTpsk"
  },
  {
    iv: "Rq7jCBCML/sGRAHp",
    ciphertext: "NkY23GqKOdSVVvG9VXSVSTmgv5c4+5A1WXkOmzFSuUW3p9ihwIcHPFMlvjl7ztmdZbS6Mav6t1mkMjukBasJY5Nsrs6ViFbTgloRcap4uDUhTvpbgc/UKN4OKUJkh/A9CeuFAdodk3lS1XrC7pxBiwyO9lON6+gRLQYpR9X5T+fklZCN9KnbmnIb/hkx/YRLhirpoutAUngf+2+TzWA9mcFbzwWaI9x2eJ8eFmalhAJMAuiQ"
  }
];

const GIFT_MAGIC_PREFIX = "XMAS-GIFT-v1\n";

function normalizeRecipientName(name) {
  return name.normalize("NFC").trim().toLocaleLowerCase("vi-VN");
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
  giftModalTitle.textContent = title;
  giftModalContent.replaceChildren();
  contentBuilder(giftModalContent);
  giftModal.classList.remove("hidden");
  document.getElementById("gift-modal-close").focus();
}

function closeGiftModal() {
  giftModal.classList.add("hidden");
  giftModalContent.replaceChildren();
  document.getElementById("ascii-canvas").focus({ preventScroll: true });
}

function showGiftMessage(name, message) {
  openGiftModal("Merry Christmas", (container) => {
    if (name) {
      const greeting = document.createElement("p");
      greeting.className = "gift-greeting";
      greeting.textContent = `Gửi ${name},`;
      container.appendChild(greeting);
    }

    const body = document.createElement("p");
    body.className = "gift-message";
    body.textContent = message;
    container.appendChild(body);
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
    nameInput.required = true;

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
        const key = await deriveGiftKey(nameInput.value, passwordInput.value, "decrypt");
        let message = null;
        for (const payload of SECRET_WISHES) {
          message = await decryptSecretWish(key, payload);
          if (message !== null) break;
        }

        if (message === null) {
          status.textContent = "Tên người nhận hoặc mật khẩu chưa đúng.";
          form.classList.remove("shake");
          void form.offsetWidth;
          form.classList.add("shake");
          return;
        }

        showGiftMessage(nameInput.value.trim(), message);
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

document.getElementById("gift-modal-close").addEventListener("click", closeGiftModal);
giftModal.addEventListener("click", (event) => {
  if (event.target === giftModal) closeGiftModal();
});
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


  let volume = 0.6;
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
      AudioController.start();
      launchTreeScene();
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
  const ISLAND_RADIUS = 2.15;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let blinkEnabled = false;
  let starOverdriveUntil = 0;
  let starScreenHit = null;
  let pointerDown = null;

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
  const BLINK_POINT_COUNT = 10;

  // Dữ liệu điểm 3D của cây thông xoắn ốc
  const treePoints = [];
  const snowParticles = [];
  // Bốn cụm đôi xen kẽ hai hộp đơn quanh chân cây.
  const giftBoxes3D = [
    { id: "sec-1", type: "secret", label: "***", x: 1.66, y: -1.22, z: 0.03, size: 0.29, rot: 0.2, cluster: "A", screenHit: null },
    { id: "sec-2", type: "secret", label: "***", x: 1.57, y: -1.22, z: 0.54, size: 0.17, rot: -0.35, cluster: "A", screenHit: null },
    { id: "pub-1", type: "public", label: "^^", x: -0.03, y: -1.22, z: 1.66, size: 0.23, rot: 0.45, cluster: "B", publicMessage: "Chúc bạn một mùa Giáng sinh an lành, ngập tràn niềm vui, yêu thương và những khoảnh khắc ấm áp bên gia đình, bạn bè.", screenHit: null },
    { id: "sec-3", type: "secret", label: "***", x: -0.54, y: -1.22, z: 1.57, size: 0.17, rot: -0.1, cluster: "B", screenHit: null },
    { id: "sec-4", type: "secret", label: "***", x: -1.66, y: -1.22, z: -0.03, size: 0.23, rot: -0.25, cluster: "C", screenHit: null },
    { id: "sec-5", type: "secret", label: "***", x: -1.57, y: -1.22, z: -0.54, size: 0.17, rot: 0.35, cluster: "C", screenHit: null },
    { id: "pub-2", type: "public", label: "^^", x: 0.03, y: -1.22, z: -1.66, size: 0.29, rot: 0.16, cluster: "D", publicMessage: "Mong ánh đèn Giáng sinh mang đến cho bạn thật nhiều bình yên, hy vọng và tiếng cười trong năm mới.", screenHit: null },
    { id: "sec-6", type: "secret", label: "***", x: 0.54, y: -1.22, z: -1.57, size: 0.17, rot: -0.45, cluster: "D", screenHit: null },
    { id: "pub-3", type: "public", label: "^^", x: 0.95, y: -1.22, z: 1.36, size: 0.23, rot: 0.42, publicMessage: "Chúc bạn luôn được ở bên những người mình yêu quý. Giáng sinh vui vẻ và năm mới thật rực rỡ!", screenHit: null },
    { id: "sec-7", type: "secret", label: "***", x: -0.95, y: -1.22, z: -1.36, size: 0.23, rot: -0.3, screenHit: null }
  ];

  // Các hạt tuyết lấp lánh & gò tuyết nhỏ cố định trên bề mặt đảo tuyết
  const groundDetails = [];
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
          const blinkIndex = strand === 0 && r === 0 && i % 53 === 0 && t < 0.94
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
    const count = 130;
    const snowChars = [".", "*", "+", "❄", "·"];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = ISLAND_RADIUS * Math.sqrt(Math.random());
      snowParticles.push({
        x: Math.cos(angle) * radius,
        y: -1.15 + Math.random() * 3.4,
        z: Math.sin(angle) * radius,
        speedY: 0.004 + Math.random() * 0.008,
        driftPhase: Math.random() * Math.PI * 2,
        char: snowChars[i % snowChars.length]
      });
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Phép chiếu 3D -> 2D với Z-depth
  function project3D(x, y, z, cosY, sinY, cosX, sinX, fov) {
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
      radius: Math.max(14, center.scale * half * 1.65),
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
    if (cam.autoSpin && !cam.isDragging) {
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
    const starOverdrive = now < starOverdriveUntil;
    const starProjection = project3D(0, 1.24, 0, cosY, sinY, cosX, sinX, fov);
    starScreenHit = starProjection
      ? { x: starProjection.screenX, y: starProjection.screenY, radius: Math.max(20, starProjection.scale * 0.24) }
      : null;

    drawSnowGround(cosY, sinY, cosX, sinX, fov, time);

    const backGifts = [];
    const frontGifts = [];
    for (const gift of giftBoxes3D) {
      const center = project3D(gift.x, gift.y + gift.size * 0.68, gift.z, cosY, sinY, cosX, sinX, fov);
      if (!center) {
        gift.screenHit = null;
      } else if (center.zCam > cam.distance) {
        backGifts.push({ gift, depth: center.zCam });
      } else {
        frontGifts.push({ gift, depth: center.zCam });
      }
    }

    backGifts.sort((a, b) => b.depth - a.depth);
    for (const item of backGifts) {
      draw3DGiftBox(item.gift, cosY, sinY, cosX, sinX, fov);
    }

    // 1. Tính toán vị trí tuyết 3D
    for (let i = 0; i < snowParticles.length; i++) {
      const p = snowParticles[i];
      p.y -= p.speedY;
      if (p.y < -1.2) {
        const angle = Math.random() * Math.PI * 2;
        const radius = ISLAND_RADIUS * Math.sqrt(Math.random());
        p.x = Math.cos(angle) * radius;
        p.z = Math.sin(angle) * radius;
        p.y = 2.2;
      }
      const wx = p.x + Math.sin(time + p.driftPhase) * 0.15;
      if (wx * wx + p.z * p.z > ISLAND_RADIUS * ISLAND_RADIUS) continue;

      const proj = project3D(wx, p.y, p.z, cosY, sinY, cosX, sinX, fov);
      if (!proj) continue;

      const alpha = Math.max(0.15, Math.min(0.85, 1.8 / proj.zCam));
      renderList.push({
        x: proj.screenX,
        y: proj.screenY,
        z: proj.zCam,
        char: p.char,
        color: `rgba(244, 247, 251, ${alpha.toFixed(2)})`,
        size: Math.max(9, Math.min(18, proj.scale * 0.048)),
        glow: false,
        shadowBlur: 0
      });
    }

    // 2. Tính toán từng điểm của cây thông xoắn ốc 3D & đổ bóng chiều sâu
    // Nguồn sáng đặt lệch phía trước trên bên phải
    const lightDir = { x: 0.45, y: 0.65, z: 0.62 };

    for (let i = 0; i < treePoints.length; i++) {
      const pt = treePoints[i];
      const proj = project3D(pt.x, pt.y, pt.z, cosY, sinY, cosX, sinX, fov);
      if (!proj) continue;

      // Xoay pháp tuyến theo góc Y của cây để ánh sáng đổ bóng động khi xoay
      const rnx = pt.nx * cosY - pt.nz * sinY;
      const rnz = pt.nz * cosY + pt.nx * sinY;
      const dotLight = rnx * lightDir.x + pt.ny * lightDir.y + rnz * lightDir.z;

      // Kết hợp ánh sáng bề mặt + độ sâu Z-buffer để chọn ký tự và màu
      const depthFactor = Math.max(0, Math.min(1, (cam.distance + 1.2 - proj.zCam) / 2.4));
      const lum = Math.max(0.05, Math.min(0.98, (dotLight + 1) * 0.35 + depthFactor * 0.45));
      const blinkStep = (time * 0.45) % BLINK_POINT_COUNT;
      const blinkDistance = Math.abs(pt.blinkIndex - blinkStep);
      const wrappedBlinkDistance = Math.min(blinkDistance, BLINK_POINT_COUNT - blinkDistance);
      const blinkPhase = pt.blinkIndex >= 0 && wrappedBlinkDistance < 1
        ? 0.5 + 0.5 * Math.cos(wrappedBlinkDistance * Math.PI)
        : 0;
      const blinkHighlight = blinkEnabled && blinkPhase > 0;

      let char = ".";
      let color = "#025373";
      let glow = false;
      let sizeMult = 0.046;
      let shadowBlur = 0;

      if (pt.type === "star") {
        char = starOverdrive ? (Math.sin(time * 18) > 0 ? "★" : "✦") : (lum > 0.55 ? "★" : "*");
        color = "#F2D06B";
        glow = pt.starCore === true;
        sizeMult = starOverdrive ? 0.058 * (1.25 + 0.18 * Math.sin(time * 18)) : 0.058;
        shadowBlur = pt.starCore ? (starOverdrive ? 42 : 10) : 0;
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
        color = depthFactor > 0.52 ? "#8FAEC9" : "#025373";
      } else {
        // Dải xoắn ốc chính: đổ bóng chi tiết theo lum & depth
        const idx = Math.min(SHADE_CHARS.length - 1, Math.floor(lum * SHADE_CHARS.length));
        char = SHADE_CHARS[idx];
        if (lum > 0.72) {
          color = "#F4F7FB"; // Ánh tuyết sáng trên cạnh dải xoắn
        } else if (lum > 0.48) {
          color = "#F2D06B"; // Vàng champagne trung gian
        } else {
          color = "#025373"; // Xanh cổ vịt vùng khuất sáng
        }
      }

      const point = {
        x: proj.screenX,
        y: proj.screenY,
        z: proj.zCam,
        char,
        color,
        size: Math.max(8, Math.min(24, proj.scale * sizeMult)),
        glow,
        shadowBlur
      };
      renderList.push(point);
      if (blinkHighlight) {
        renderList.push({
          ...point,
          color: pt.blinkIndex % 2 === 0 ? "#F2D06B" : "#F4F7FB",
          size: point.size * (1 + blinkPhase * 0.22),
          glow: false,
          shadowBlur: 0,
          alpha: blinkPhase
        });
      }
    }

    // Sắp xếp Painter's Algorithm (xa vẽ trước, gần vẽ đè lên sau)
    renderList.sort((a, b) => b.z - a.z);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < renderList.length; i++) {
      const item = renderList[i];
      ctx.font = `600 ${item.size.toFixed(1)}px "SF Mono", "Fira Code", Consolas, monospace`;
      ctx.fillStyle = item.color;
      ctx.globalAlpha = item.alpha === undefined ? 1 : item.alpha;
      if (item.glow) {
        ctx.shadowColor = item.color;
        ctx.shadowBlur = item.shadowBlur || 10;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fillText(item.char, item.x, item.y);
    }
    ctx.globalAlpha = 1;

    if (starOverdrive) drawStarOverdrive(starScreenHit, time);

    frontGifts.sort((a, b) => b.depth - a.depth);
    for (const item of frontGifts) {
      draw3DGiftBox(item.gift, cosY, sinY, cosX, sinX, fov);
    }

    requestAnimationFrame(render);
  }

  // --- SỰ KIỆN TƯƠNG TÁC CHUỘT & CẢM ỨNG (XOAY + TIẾN/LÙI PHÓNG TO THU NHỎ) ---
  function findCanvasHit(x, y) {
    if (starScreenHit) {
      const distance = Math.hypot(x - starScreenHit.x, y - starScreenHit.y);
      if (distance <= starScreenHit.radius) return { type: "star" };
    }

    const hits = giftBoxes3D
      .filter((gift) => gift.screenHit && Math.hypot(x - gift.screenHit.x, y - gift.screenHit.y) <= gift.screenHit.radius)
      .sort((a, b) => a.screenHit.z - b.screenHit.z);
    return hits.length ? { type: "gift", gift: hits[0] } : null;
  }

  function updateCanvasCursor(x, y) {
    if (cam.isDragging) return;
    canvas.style.cursor = findCanvasHit(x, y) ? "pointer" : "grab";
  }

  function activateCanvasHit(x, y) {
    const hit = findCanvasHit(x, y);
    if (!hit) return;
    if (hit.type === "star") {
      starOverdriveUntil = performance.now() + 3000;
    } else if (hit.gift.type === "public") {
      showGiftMessage("", hit.gift.publicMessage);
    } else {
      showSecretGiftForm();
    }
  }

  function bindInteractions() {
    // Chuột kéo xoay
    canvas.addEventListener("mousedown", (e) => {
      cam.isDragging = true;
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
      const clickDistance = pointerDown ? Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) : Infinity;
      if (pointerDown && clickDistance < 8) activateCanvasHit(e.clientX, e.clientY);
      pointerDown = null;
      cam.isDragging = false;
      updateCanvasCursor(e.clientX, e.clientY);
    });

    // Con lăn chuột: tiến lên / lùi lại trong không gian 3D
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      cam.targetDist = Math.max(1.8, Math.min(8.5, cam.targetDist + e.deltaY * 0.003));
    }, { passive: false });

    // Cảm ứng điện thoại: 1 ngón xoay, 2 ngón chụm/mở tiến lùi
    canvas.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) {
        cam.isDragging = true;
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
      const touch = e.changedTouches[0];
      const clickDistance = pointerDown && touch
        ? Math.hypot(touch.clientX - pointerDown.x, touch.clientY - pointerDown.y)
        : Infinity;
      if (pointerDown && clickDistance < 8) activateCanvasHit(touch.clientX, touch.clientY);
      pointerDown = null;
      cam.isDragging = false;
      cam.pinchDist = 0;
    });

    canvas.addEventListener("touchcancel", () => {
      pointerDown = null;
      cam.isDragging = false;
      cam.pinchDist = 0;
    });

    blinkButton.addEventListener("click", () => {
      blinkEnabled = !blinkEnabled;
      blinkButton.setAttribute("aria-pressed", String(blinkEnabled));
      blinkButton.setAttribute("aria-label", blinkEnabled ? "Tắt đèn nhấp nháy" : "Bật đèn nhấp nháy");
      blinkButton.title = blinkEnabled ? "Tắt đèn nhấp nháy" : "Bật đèn nhấp nháy";
      blinkButton.classList.toggle("active", blinkEnabled);
      blinkButton.textContent = blinkEnabled ? "✧" : "✦";
    });

    // Nút điều khiển tiến/lùi trên màn hình
    document.getElementById("btn-zoom-in").addEventListener("click", () => {
      cam.targetDist = Math.max(1.8, cam.targetDist - 0.55);
    });
    document.getElementById("btn-zoom-out").addEventListener("click", () => {
      cam.targetDist = Math.min(8.5, cam.targetDist + 0.55);
    });
    document.getElementById("btn-reset-cam").addEventListener("click", () => {
      cam.targetDist = 4.3;
      cam.rotX = 0.4;
    });
  }

  function init() {
    resize();
    buildSpiralTree();
    buildSnow();
    bindInteractions();
    window.addEventListener("resize", resize);
    requestAnimationFrame(render);
  }
  return { init };
})();

function launchTreeScene() {
  mainStage.classList.remove("hidden");
  mainStage.setAttribute("aria-hidden", "false");
  AsciiTree3D.init();

  requestAnimationFrame(() => {
    gateScreen.classList.add("unlocked");
    mainStage.classList.add("visible");
  });

  setTimeout(() => {
    gateScreen.style.display = "none";
  }, 750);
}