/* "Add to Home Screen" button on the buyer page.
   Android/desktop Chrome and Edge: opens the browser's own install prompt.
   iPhone/iPad: there is no prompt, so we show the two steps instead. */
(() => {
  const btn = document.getElementById("installBtn");
  // Already opened from the home screen icon: nothing to offer
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) return;

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
                (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let prompt = null;
  if (isIOS) btn.hidden = false;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    prompt = e;
    btn.hidden = false;
  });
  window.addEventListener("appinstalled", () => { btn.hidden = true; });

  btn.addEventListener("click", async () => {
    if (prompt) {
      const p = prompt;
      prompt = null;       // a prompt can only be used once
      btn.hidden = true;   // the browser offers it again later if the buyer says no
      p.prompt();
      return;
    }
    const sheet = document.getElementById("sheet");
    sheet.setAttribute("aria-label", "Add to Home Screen");
    sheet.innerHTML = `
      <div class="body">
        <h3>Add to Home Screen</h3>
        <ol class="steps">
          <li>Tap the <b>Share</b> button in your browser.</li>
          <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        </ol>
        <p class="muted">Don't see it? Open this page in Safari first.</p>
        <div class="actions"><button class="btn" id="cancel">Got it</button></div>
      </div>`;
    document.getElementById("overlay").hidden = false;
    document.body.classList.add("lock");
  });
})();
