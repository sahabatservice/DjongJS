import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { signal, h, mount, createAction } from '../src/ui/client.js';

function createMockDom() {
  const makeNode = (tag) => {
    const node = {
      tag,
      nodeType: 1,
      className: '',
      attrs: {},
      children: [],
      listeners: {},
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
      removeAttribute(k) {
        delete this.attrs[k];
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      addEventListener(evt, fn) {
        this.listeners[evt] = fn;
      },
      click() {
        this.listeners.click?.();
      },
      set innerHTML(_v) {
        this.children = [];
      },
    };
    return node;
  };

  return {
    createElement: (tag) => makeNode(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: text }),
  };
}

describe('DjongJS declarative components (h, mount) & createAction', () => {
  const origDoc = globalThis.document;
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.document = origDoc;
    globalThis.fetch = origFetch;
  });

  it('renders reactive components with h() and mount() without Virtual DOM', () => {
    globalThis.document = createMockDom();
    const root = globalThis.document.createElement('div');

    function Counter() {
      const count = signal(0);
      return h(
        'button',
        {
          class: () => (count.value > 0 ? 'active' : 'idle'),
          onClick: () => {
            count.value += 1;
          },
        },
        'Count: ',
        () => count.value
      );
    }

    const btn = mount(Counter, root);
    assert.equal(btn.className, 'idle');
    assert.equal(btn.children[0].textContent, 'Count: ');
    assert.equal(btn.children[1].textContent, '0');

    btn.click();
    assert.equal(btn.className, 'active');
    assert.equal(btn.children[1].textContent, '1');
  });

  it('tracks loading, data, and error signals via createAction()', async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: true, data: { saved: true } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    const save = createAction('notes.save');
    assert.equal(save.loading.value, false);

    const res = await save.run({ text: 'hello' });
    assert.deepEqual(res, { saved: true });
    assert.equal(save.loading.value, false);
    assert.equal(save.error.value, null);
    assert.deepEqual(save.data.value, { saved: true });
  });
});
