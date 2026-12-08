export const NAV_LINKS = [
  { label: 'About', href: '#about' },
  { label: 'FAQ', href: '#faq' },
];

/*
 * "Join the list" asks the hero to drop the poster and put the cursor in the
 * email field. The header is its own app, so it asks with a window event; the
 * link still points at the form if nothing is listening.
 */
export const JOIN_EVENT = 'hoohacks:join';

export function joinList(event: { preventDefault: () => void }): void {
  if (!document.getElementById('join-the-list')) return;
  event.preventDefault();
  window.dispatchEvent(new Event(JOIN_EVENT));
}
