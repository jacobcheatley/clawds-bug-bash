type Child = Node | string | null;
interface Props {
  class?: string;
  title?: string;
  disabled?: boolean;
  onClick?: () => void;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.class) element.className = props.class;
  if (props.title) element.title = props.title;
  if (props.disabled && element instanceof HTMLButtonElement) element.disabled = true;
  if (props.onClick) element.addEventListener("click", props.onClick);
  element.append(...children.filter((child) => child !== null));
  return element;
}

export function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`No element with id "${id}" in index.html`);
  return element;
}

export function image(src: string, alt: string): HTMLImageElement {
  const element = document.createElement("img");
  element.src = src;
  element.alt = alt;
  return element;
}
