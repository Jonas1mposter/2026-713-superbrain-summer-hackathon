'use client';

export default function ResetTourButton() {
  return (
    <button
      onClick={() => { localStorage.removeItem('star-sprout-tour-done'); window.location.reload(); }}
      className="mt-2 text-xs text-amber-500 hover:text-amber-600 underline"
      type="button"
    >
      重新看新手指引
    </button>
  );
}
