// Lessons watch what the person does and tick each step off by itself.
// "when" is the name of something that happened (see emit() in the code).
import { P } from './templates.js';
import { newDoc } from '../lib/store.js';

const page = (name, w = 1000, h = 1000, bg = '#ffffff') => newDoc(name, w, h, bg);
export const LESSONS = [
  { id: 'start', name: 'Your first five minutes', what: 'Draw, move, resize and colour.', doc: () => page('My first drawing'), steps: [
    { tool: 'rect', do: 'Draw a rectangle', how: 'Pick the Rectangle tool, then press and drag on the white page.', when: 'create:rect' },
    { tool: 'select', do: 'Move it', how: 'The Selection tool is ready. Press on the rectangle and drag it somewhere else.', when: 'move' },
    { tool: 'select', do: 'Make it bigger', how: 'Drag one of the small white squares around it.', when: 'resize' },
    { do: 'Change its colour', how: 'In the Design panel, look for Fill and pick a new colour.', when: 'colour', tab: 'design' },
    { tool: 'select', do: 'Round the corners', how: 'Drag the blue dot near the top left corner towards the middle.', when: 'radius' },
    { tool: 'ellipse', do: 'Add a perfect circle', how: 'Pick the Ellipse tool and hold Shift while you drag.', when: 'create:ellipse' },
    { do: 'Undo it', how: 'Press Ctrl and Z, or the back arrow at the top. You can undo 150 steps.', when: 'undo' }] },
  { id: 'logo', name: 'Make a logo', what: 'Cut one shape with another, add a name, export it.', doc: () => page('My first logo'), steps: [
    { tool: 'ellipse', do: 'Draw a big circle', how: 'Pick the Ellipse tool, hold Shift and drag.', when: 'create:ellipse' },
    { do: 'Make a copy', how: 'Press Ctrl and D for a copy, or use the copy button at the top of the Design panel.', when: 'duplicate' },
    { tool: 'select', do: 'Overlap them', how: 'Drag the copy so it covers part of the first circle.', when: 'move' },
    { tool: 'select', do: 'Select both', how: 'Hold Shift and click the other circle, or drag a box around both.', when: 'multi' },
    { do: 'Cut the front one out', how: 'In the Design panel, under Combine shapes, choose Minus Front. You have made a moon.', when: 'minus', tab: 'design' },
    { tool: 'text', do: 'Add a name', how: 'Pick the Type tool, click under the moon and type a name. Click away when you are done.', when: 'create:text' },
    { do: 'Choose a font', how: 'With the name selected, choose a font in the Design panel.', when: 'font', tab: 'design' },
    { do: 'Centre it on the page', how: 'Under Arrange, press the button that centres things left to right.', when: 'align', tab: 'design' },
    { do: 'Export it', how: 'Press Export at the top. SVG is best for logos, because it stays sharp at any size.', when: 'export' }] },
  { id: 'pen', name: 'Get to know the Pen', what: 'Straight lines, curves and closing a shape.', style: { fill: null, stroke: '#ff5a1f', sw: 8 }, doc: () => ({ ...page('Pen practice'), kids: [{ ...P('M500 180C760 300 780 640 500 820C220 640 240 300 500 180Z', null, { stroke: '#b9b9b2', sw: 6, dash: 2, gap: 16, cap: 'round' }), name: 'Tracing guide', lock: true }] }), steps: [
    { tool: 'pen', do: 'Start at the top of the leaf', how: 'Pick the Pen and click once on the top tip of the dotted leaf.', when: 'pen:point' },
    { tool: 'pen', do: 'Pull out a curve', how: 'Press on the bottom tip and, without letting go, drag down and to the left. The line bends.', when: 'pen:curve' },
    { tool: 'pen', do: 'Close the shape', how: 'Click the first point again. A label says Close shape when you are on it.', when: 'pen:close' },
    { tool: 'direct', do: 'Adjust a handle', how: 'Pick Direct Selection, click a point, then drag one of the round blue handles until it follows the dots.', when: 'handle' },
    { tool: 'direct', do: 'Turn a sharp point smooth', how: 'Double click any point to switch it between sharp and smooth.', when: 'smooth' }] },
  { id: 'poster', name: 'Design a poster', what: 'Big type, a background and lining things up.', doc: () => ({ ...page('My first poster', 793.7, 1122.52, '#ffd670'), unit: 'mm' }), steps: [
    { tool: 'text', do: 'Write a headline', how: 'Pick the Type tool, click near the top and type two or three words.', when: 'create:text' },
    { do: 'Give it a loud font', how: 'Open the fonts in the Design panel and try something from Display.', when: 'font', tab: 'design' },
    { tool: 'select', do: 'Make it huge', how: 'Drag a corner until the words nearly fill the width of the page.', when: 'resize' },
    { do: 'Add a shape', how: 'Open Library, then Shapes, and choose one.', when: 'shape', tab: 'library' },
    { do: 'Send it behind the words', how: 'Under Arrange in the Design panel, press To back.', when: 'order', tab: 'design' },
    { do: 'Centre it', how: 'Under Arrange, line it up with the middle of the page.', when: 'align', tab: 'design' },
    { do: 'Save it for printing', how: 'Press Export and choose PDF.', when: 'export' }] },
  { id: 'badge', name: 'Build a round badge', what: 'Curved type and copies around a circle.', doc: () => page('My first badge', 1000, 1000, '#eef1ff'), steps: [
    { tool: 'ellipse', do: 'Draw a circle', how: 'Hold Shift while you drag, about half the size of the page.', when: 'create:ellipse' },
    { do: 'Centre it on the page', how: 'Under Arrange, use both centre buttons.', when: 'align', tab: 'design' },
    { tool: 'text', do: 'Type a name', how: 'Click above the circle and type.', when: 'create:text' },
    { do: 'Bend the words', how: 'In the Design panel, under Type, move the Curve slider to the right.', when: 'curve', tab: 'design' },
    { tool: 'star', do: 'Draw a small star', how: 'Pick the Star tool and draw one near the top of the circle.', when: 'create:star' },
    { do: 'Repeat it around', how: 'Under Repeat, choose Around a circle.', when: 'repeat', tab: 'design' }] },
];
