/**
 * main.js
 * Application bootstrap for Eclipse Chronograph (G1116).
 */

window.addEventListener("DOMContentLoaded", () => {
  const game = new window.EclipseGame.EclipseChronographGame();
  window.__eclipseGame = game;
  game.start();
});
