// The mouse belongs to the game while she is out in the city: it turns the view
// and shows no pointer. A page or a menu gives it back at once. The browser
// lends it only after a click or a key, and takes it away on Escape.
function createCapture(canvas, { wanted, lost }) {
  const on = () => document.pointerLockElement === canvas;
  let ours = false, // let go by us, so it comes back without being asked for
    gesture = -9e9, // when something was pressed last
    asked = -9e9;
  for (const type of ["pointerdown", "keydown"])
    addEventListener(type, (e) => { if (e.code !== "Escape" && e.pointerType !== "touch") gesture = performance.now(); }, { capture: true });
  document.addEventListener("pointerlockchange", () => {
    if (on()) ours = false;
    else if (!ours && document.hasFocus()) lost();
  });
  return {
    get on() { return on(); },
    /** Once a picture: is it where it belongs? */
    mind() {
      if (!canvas.requestPointerLock) return;
      const now = performance.now(), want = wanted();
      if (on()) {
        if (!want) (ours = true), document.exitPointerLock();
      } else if (want && document.hasFocus() && (ours || now - gesture < 900) && now - asked > 400) {
        asked = now;
        try {
          canvas.requestPointerLock()?.catch?.(() => (ours = false));
        } catch {
          ours = false;
        }
      }
    },
  };
}
