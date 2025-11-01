/* Deluxe Classic Vertical Photo Strip - script.js
   - 3 frames (0..2)
   - capture fills next empty frame, select frame to edit
   - stickers per frame: add, drag, resize (slider), delete (double-tap)
   - save merges frames + stickers into one tall PNG and triggers ghost prank
   - background ambient audio with mute/unmute toggle
*/

const video = document.getElementById("video");
const canvases = Array.from(document.querySelectorAll(".photo-canvas"));
const stickerLayers = Array.from(document.querySelectorAll(".sticker-layer"));
const slotEls = Array.from(document.querySelectorAll(".slot"));

const captureBtn = document.getElementById("captureBtn");
const saveBtn = document.getElementById("saveBtn");
const retakeBtn = document.getElementById("retakeBtn");
const muteBtn = document.getElementById("muteBtn");

const stickerItems = Array.from(document.querySelectorAll(".sticker-item"));
const stickerControls = document.getElementById("sticker-controls");
const sizeSlider = document.getElementById("sizeSlider");
const deleteStickerBtn = document.getElementById("deleteSticker");

const ghostPopup = document.getElementById("ghostPopup");
const ambientAudio = document.getElementById("ambientAudio");
const screamAudio = document.getElementById("screamAudio");

let filledFrames = 0;           // how many frames are already captured (0..3)
let currentSlot = 0;           // selected slot for editing
let slotStickers = [[],[],[]]; // arrays of sticker DOM nodes per slot
let selectedSticker = null;
let isMuted = false;

// -----------------------------------
// Start camera and set canvas sizes
// -----------------------------------
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    video.srcObject = stream;
    await video.play();

    // set each canvas internal resolution to the video natural resolution
    canvases.forEach(c => {
      c.width = video.videoWidth || 1280;
      c.height = video.videoHeight || 720;
    });

    // start ambient audio (muted by default until user toggles)
    ambientAudio.volume = 0.24;
    ambientAudio.play().catch(()=>{}); // most browsers allow play after user gesture; will be controlled by mute toggle
  } catch (e) {
    alert("Camera access denied or not available.");
    console.error(e);
  }
}
startCamera();

// -----------------------------------
// slot selection
// -----------------------------------
slotEls.forEach((slotEl, idx) => {
  slotEl.addEventListener("click", (ev) => {
    // if clicking a sticker inside, don't change slot selection
    if (ev.target && ev.target.classList && ev.target.classList.contains("placed-sticker")) return;
    selectSlot(idx);
  });
});
selectSlot(0);

function selectSlot(index) {
  currentSlot = index;
  slotEls.forEach((s, i) => s.classList.toggle("selected", i === index));
  // if a sticker selected but belongs to different slot, deselect
  if (selectedSticker && Number(selectedSticker.dataset.slot) !== currentSlot) {
    deselectSticker();
  }
  updateStickerControlsVisibility();
}

// -----------------------------------
// capture logic: fill next empty frame
// -----------------------------------
captureBtn.addEventListener("click", () => {
  if (!video.videoWidth || !video.videoHeight) {
    alert("Camera is not ready yet. Try a moment later.");
    return;
  }

  const next = getNextEmptyFrame();
  const targetIndex = next === -1 ? 2 : next; // overwrite last if full
  captureIntoFrame(targetIndex);

  filledFrames = Math.max(filledFrames, targetIndex + 1);
  if (filledFrames > 0) {
    saveBtn.disabled = false;
    retakeBtn.disabled = false;
  }
});

function getNextEmptyFrame() {
  // simple: consider frames filled if they have been captured (we track filledFrames)
  if (filledFrames < canvases.length) return filledFrames;
  return -1;
}

function captureIntoFrame(idx) {
  const c = canvases[idx];
  const ctx = c.getContext("2d");
  // ensure internal resolution matches video for quality
  c.width = video.videoWidth || c.width;
  c.height = video.videoHeight || c.height;
  ctx.drawImage(video, 0, 0, c.width, c.height);

  // visually show that this frame has content by adding a subtle highlight
  selectSlot(idx);
}

// -----------------------------------
// retake: clear all frames & stickers
// -----------------------------------
retakeBtn.addEventListener("click", () => {
  canvases.forEach(c => {
    const ctx = c.getContext("2d");
    ctx.clearRect(0,0,c.width,c.height);
  });
  slotStickers.forEach((arr, i) => {
    arr.forEach(n => n.remove());
    slotStickers[i] = [];
  });
  filledFrames = 0;
  saveBtn.disabled = true;
  retakeBtn.disabled = true;
  deselectSticker();
  selectSlot(0);
});

// -----------------------------------
// stickers: add to current slot
// -----------------------------------
stickerItems.forEach(item => {
  item.addEventListener("click", () => {
    if (filledFrames === 0 && !isAnyCanvasDrawn()) {
      alert("Capture at least one frame before adding stickers.");
      return;
    }
    addStickerToSlot(currentSlot, item.src);
  });
});

function isAnyCanvasDrawn() {
  return canvases.some(c => {
    const ctx = c.getContext("2d");
    const data = ctx.getImageData(0,0,1,1).data;
    return data.some(v => v !== 0);
  });
}

function addStickerToSlot(slotIndex, src) {
  const layer = stickerLayers[slotIndex];
  const img = document.createElement("img");
  img.src = src;
  img.className = "placed-sticker";
  img.dataset.slot = slotIndex;
  img.style.width = "120px";
  img.style.left = `calc(50% - 60px)`;
  img.style.top = `calc(50% - 60px)`;
  img.style.transform = "translate(0,0)";
  img.style.pointerEvents = "auto";

  layer.appendChild(img);
  slotStickers[slotIndex].push(img);

  makeStickerInteractive(img);
  selectSticker(img);
}

// -----------------------------------
// sticker interactivity: drag & select & double-tap delete
// -----------------------------------
function makeStickerInteractive(sticker) {
  // pointer-based drag
  let isDown = false;
  let startX = 0, startY = 0, origLeft = 0, origTop = 0;

  sticker.addEventListener("pointerdown", (ev) => {
    ev.stopPropagation();
    selectSticker(sticker);
    sticker.setPointerCapture(ev.pointerId);
    isDown = true;
    const rect = sticker.getBoundingClientRect();
    startX = ev.clientX;
    startY = ev.clientY;
    origLeft = rect.left;
    origTop = rect.top;
  });

  sticker.addEventListener("pointermove", (ev) => {
    if (!isDown) return;
    ev.preventDefault();
    const layerRect = sticker.parentElement.getBoundingClientRect();
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    const newLeft = origLeft + dx - layerRect.left;
    const newTop = origTop + dy - layerRect.top;
    sticker.style.left = `${newLeft}px`;
    sticker.style.top = `${newTop}px`;
  });

  sticker.addEventListener("pointerup", (ev) => {
    isDown = false;
    try { sticker.releasePointerCapture(ev.pointerId); } catch(e){}
  });

  // double-tap/double-click to delete
  let lastTap = 0;
  sticker.addEventListener("click", (ev) => {
    const now = Date.now();
    if (now - lastTap < 300) {
      // double -> delete
      const slot = Number(sticker.dataset.slot);
      sticker.remove();
      slotStickers[slot] = slotStickers[slot].filter(s => s !== sticker);
      if (selectedSticker === sticker) deselectSticker();
    }
    lastTap = now;
  });
}

// select a sticker (show controls)
function selectSticker(sticker) {
  if (selectedSticker && selectedSticker !== sticker) {
    selectedSticker.classList.remove("selected");
  }
  selectedSticker = sticker;
  selectedSticker.classList.add("selected");
  // update controls
  sizeSlider.value = parseInt(selectedSticker.style.width) || selectedSticker.width || 120;
  updateStickerControlsVisibility();
}

function deselectSticker() {
  if (!selectedSticker) return;
  selectedSticker.classList.remove("selected");
  selectedSticker = null;
  updateStickerControlsVisibility();
}

function updateStickerControlsVisibility() {
  if (!stickerControls) return;
  if (selectedSticker) stickerControls.classList.remove("hidden");
  else stickerControls.classList.add("hidden");
}

// size slider action
if (sizeSlider) {
  sizeSlider.addEventListener("input", () => {
    if (!selectedSticker) return;
    selectedSticker.style.width = `${sizeSlider.value}px`;
  });
}

// delete button
if (deleteStickerBtn) {
  deleteStickerBtn.addEventListener("click", () => {
    if (!selectedSticker) return;
    const slot = Number(selectedSticker.dataset.slot);
    selectedSticker.remove();
    slotStickers[slot] = slotStickers[slot].filter(s => s !== selectedSticker);
    selectedSticker = null;
    updateStickerControlsVisibility();
  });
}

// dismiss sticker selection when tapping outside
document.addEventListener("pointerdown", (ev) => {
  if (ev.target && ev.target.classList && ev.target.classList.contains("placed-sticker")) return;
  if (selectedSticker) {
    selectedSticker.classList.remove("selected");
    selectedSticker = null;
    updateStickerControlsVisibility();
  }
});

// -----------------------------------
// SAVE: merge all frames and stickers into one tall strip PNG
// -----------------------------------
saveBtn.addEventListener("click", async () => {
  if (filledFrames === 0 && !isAnyCanvasDrawn()) {
    alert("Please capture at least one photo before saving.");
    return;
  }

  // Determine final image width (use max canvas width)
  const widths = canvases.map(c => c.width || 640);
  const heights = canvases.map(c => c.height || 480);
  const finalWidth = Math.max(...widths);
  const gap = Math.round(finalWidth * 0.03); // small gap between frames
  const finalHeight = heights.reduce((s,h) => s + h, 0) + gap * (canvases.length - 1);

  const finalCanvas = document.createElement("canvas");
  finalCanvas.width = finalWidth;
  finalCanvas.height = finalHeight;
  const fctx = finalCanvas.getContext("2d");

  // background glow behind strip
  fctx.fillStyle = "#070407";
  fctx.fillRect(0,0,finalWidth,finalHeight);

  let y = 0;
  for (let i = 0; i < canvases.length; i++) {
    const c = canvases[i];

    // draw canvas image (if empty, draw a soft placeholder)
    if (c.width && c.height) {
      // scale canvas content to finalWidth maintaining aspect (fit width)
      const targetH = Math.round((c.height / c.width) * finalWidth);
      fctx.drawImage(c, 0, y, finalWidth, targetH);
      // draw small white border to mimic real strip (inside)
      fctx.strokeStyle = "rgba(255,255,255,0.12)";
      fctx.lineWidth = Math.max(6, Math.round(finalWidth * 0.01));
      fctx.strokeRect(2, y+2, finalWidth-4, targetH-4);
      // draw stickers for this slot
      await drawStickersForSlotOnContext(i, fctx, finalWidth, targetH, y);
      y += targetH + gap;
    } else {
      // placeholder blank frame
      const targetH = Math.round(finalWidth * (3/4));
      fctx.fillStyle = "#111111";
      fctx.fillRect(0, y, finalWidth, targetH);
      y += targetH + gap;
    }
  }

  // download final image
  const url = finalCanvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `halloween-strip-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();

  // play ghost prank after a short delay
  setTimeout(() => {
    showGhostPrank();
  }, 800);
});

// helper: draw stickers for a slot onto final context, with mapping
async function drawStickersForSlotOnContext(slotIndex, fctx, drawWidth, drawHeight, yOffset) {
  // get display DOM rect of the canvas for this slot
  const canvasEl = canvases[slotIndex];
  const canvasRect = canvasEl.getBoundingClientRect();

  // get the actual canvas internal size
  const canvasWidthPx = canvasEl.width;
  const canvasHeightPx = canvasEl.height;
  // compute scale factors from displayed rect -> canvas internal pixels
  const scaleX = canvasWidthPx / canvasRect.width;
  const scaleY = canvasHeightPx / canvasRect.height;

  // compute scale to final drawWidth
  const scaleToFinal = drawWidth / canvasWidthPx;

  const stickers = slotStickers[slotIndex] || [];
  for (const stk of stickers) {
    // skip if removed
    if (!stk.parentElement) continue;
    // get bounding rect on screen
    const sRect = stk.getBoundingClientRect();
    // position relative to canvas display
    const xInCanvasDisplay = sRect.left - canvasRect.left;
    const yInCanvasDisplay = sRect.top - canvasRect.top;
    const wDisplay = sRect.width;
    const hDisplay = sRect.height;

    // convert to canvas pixel coordinates
    const xCanvas = xInCanvasDisplay * scaleX;
    const yCanvas = yInCanvasDisplay * scaleY;
    const wCanvas = wDisplay * scaleX;
    const hCanvas = hDisplay * scaleY;

    // final draw coordinates on finalCanvas
    const finalX = Math.round(xCanvas * scaleToFinal);
    const finalY = Math.round(yOffset + yCanvas * scaleToFinal);
    const finalW = Math.round(wCanvas * scaleToFinal);
    const finalH = Math.round(hCanvas * scaleToFinal);

    // draw image (sticker is an <img>)
    try {
      // ensure sticker image is loaded
      if (!stk.complete) {
        await new Promise(res => { stk.onload = res; stk.onerror = res; });
      }
      fctx.drawImage(stk, finalX, finalY, finalW, finalH);
    } catch (e) {
      console.warn("Failed to draw sticker on final canvas", e);
    }
  }
}

// -----------------------------------
// ghost prank: show + sound
// -----------------------------------
function showGhostPrank() {
  ghostPopup.classList.remove("hidden");
  ghostPopup.style.display = "flex";
  if (!isMuted) {
    screamAudio.currentTime = 0;
    screamAudio.volume = 0.9;
    screamAudio.play().catch(() => {});
  }
  setTimeout(() => {
    ghostPopup.classList.add("hidden");
    ghostPopup.style.display = "none";
  }, 2800);
}
ghostPopup.addEventListener("click", () => {
  ghostPopup.classList.add("hidden");
  ghostPopup.style.display = "none";
});

// -----------------------------------
// Mute toggle (controls ambient + scream)
 // -----------------------------------
muteBtn.addEventListener("click", () => {
  isMuted = !isMuted;
  if (isMuted) {
    ambientAudio.muted = true;
    screamAudio.muted = true;
    muteBtn.textContent = "🔇 Muted";
    muteBtn.classList.add("subtle");
  } else {
    ambientAudio.muted = false;
    screamAudio.muted = false;
    muteBtn.textContent = "🔈 Mute";
    muteBtn.classList.remove("subtle");
    // try to resume ambient audio if paused
    ambientAudio.play().catch(()=>{});
  }
});

// -----------------------------------
// helper: select/deselect sticker & controls
// -----------------------------------
function selectSticker(stk) {
  // deselect old
  if (selectedSticker && selectedSticker !== stk) {
    selectedSticker.classList.remove("selected");
  }
  selectedSticker = stk;
  selectedSticker.classList.add("selected");
  // set slider value
  sizeSlider.value = parseInt(selectedSticker.style.width, 10) || selectedSticker.width || 120;
  updateStickerControlsVisibility();
}

function deselectSticker() {
  if (!selectedSticker) return;
  selectedSticker.classList.remove("selected");
  selectedSticker = null;
  updateStickerControlsVisibility();
}

function updateStickerControlsVisibility() {
  if (!stickerControls) return;
  if (selectedSticker) stickerControls.classList.remove("hidden");
  else stickerControls.classList.add("hidden");
}

// change slider => resize selected sticker
if (sizeSlider) {
  sizeSlider.addEventListener("input", () => {
    if (!selectedSticker) return;
    selectedSticker.style.width = `${sizeSlider.value}px`;
  });
}

// delete button wiring (if present)
if (deleteStickerBtn) {
  deleteStickerBtn.addEventListener("click", () => {
    if (!selectedSticker) return;
    const slot = Number(selectedSticker.dataset.slot);
    selectedSticker.remove();
    slotStickers[slot] = slotStickers[slot].filter(s => s !== selectedSticker);
    selectedSticker = null;
    updateStickerControlsVisibility();
  });
}

// deselect sticker when clicking outside
document.addEventListener("pointerdown", (e) => {
  if (e.target && e.target.classList && e.target.classList.contains("placed-sticker")) return;
  if (selectedSticker) {
    selectedSticker.classList.remove("selected");
    selectedSticker = null;
    updateStickerControlsVisibility();
  }
});

// ensure canvas display sizes match slot size for consistent bounding boxes
function syncCanvasDisplaySizes() {
  slotEls = document.querySelectorAll(".slot");
  slotEls.forEach((slotEl, idx) => {
    const canvas = canvases[idx];
    const rect = slotEl.getBoundingClientRect();
    canvas.style.width = rect.width + "px";
    canvas.style.height = rect.height + "px";
  });
}
window.addEventListener("resize", syncCanvasDisplaySizes);
setTimeout(syncCanvasDisplaySizes, 500);
