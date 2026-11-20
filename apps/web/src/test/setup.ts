import '@testing-library/jest-dom';

// jsdom has no native modal-dialog implementation; browser checks exercise
// the real focus trap, Escape handling and focus restoration.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
}
