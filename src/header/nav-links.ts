export const NAV_LINKS = [
  { label: 'About', href: '#about' },
  { label: 'FAQ', href: '#faq' },
];

/*
 * "Register" asks the hero to drop the poster on the first click, then
 * reroutes to app.hoohacks.io/register on the second click. The header is its
 * own app, so it asks with a window event; the link points directly to the
 * registration site if nothing is listening.
 */
export const REGISTER_URL = 'https://app.hoohacks.io/register';
export const JOIN_EVENT = 'hoohacks:join';

let hasRevealedPoster = false;

export function handleRegisterClick(event: { preventDefault: () => void }): void {
  if (
    hasRevealedPoster ||
    !document.getElementById('join-the-list') ||
    !document.querySelector('.ph-hero.is-live')
  ) {
    return;
  }
  event.preventDefault();
  hasRevealedPoster = true;
  window.dispatchEvent(new Event(JOIN_EVENT));
}
