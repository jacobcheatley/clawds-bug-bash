import { h } from "./dom";

const TOAST_SECONDS = 4.5;

export class Notices {
  private bannerTimeout = 0;

  constructor(private readonly toasts: HTMLElement, private readonly banner: HTMLElement) {}

  toast(title: string, text: string): void {
    const toast = h("div", { class: "toast" }, h("b", {}, title), ` ${text}`);
    this.toasts.append(toast);
    window.setTimeout(() => toast.remove(), TOAST_SECONDS * 1000);
  }

  announce(title: string, subtitle: string, seconds: number): void {
    this.banner.replaceChildren(title, h("small", {}, subtitle));
    this.banner.classList.add("show");
    window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => this.banner.classList.remove("show"), seconds * 1000);
  }

  clear(): void {
    this.toasts.replaceChildren();
    this.banner.classList.remove("show");
  }
}
