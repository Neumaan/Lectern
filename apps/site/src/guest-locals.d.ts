import type { GuestUnavailablePage } from "./guest-copy.ts";

declare global {
  namespace App {
    interface Locals {
      /** Set by the site Worker for the guest route, from the published copy or the build's. */
      guestUnavailablePage?: GuestUnavailablePage;
    }
  }
}
