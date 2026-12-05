/**
 * main.js
 * Entry point for Eclipse Chronograph.
 * Initializes the game instance once the DOM is ready.
 */

window.addEventListener("DOMContentLoaded", () => {
  const game = new window.EclipseGame.EclipseChronographGame();
  window.__eclipseGame = game;
  game.start();
});
