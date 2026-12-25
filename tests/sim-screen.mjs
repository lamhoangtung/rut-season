// stands in for js/screen.js when there is no graphics card
export function openScreen() { return { canvas: document.createElement('canvas'), context: {}, how: 'none', samples: 4, owed: () => 0, frame() {} }; }
