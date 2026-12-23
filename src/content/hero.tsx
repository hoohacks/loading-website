import { useEffect, useRef, useState } from 'react';
import { JOIN_EVENT, REGISTER_URL } from '../header/nav-links';
import { MAILCHIMP_ACTION, MAILCHIMP_AUDIENCE, MAILCHIMP_SINK } from './mailchimp';
import { mountPoster, type PosterHandle } from './poster/stage';
import './poster/poster.css';

const SUBMIT_TIMEOUT_MS = 12000;

type SubmitState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'done'; email: string }
  | { status: 'failed' };

function RegisterCta({
  registerRef,
}: {
  registerRef: React.RefObject<HTMLAnchorElement | null>;
}): React.JSX.Element {
  return (
    <div className="ph-register-block">
      <p className="ph-form-title">Registration open now!</p>
      <a className="ph-register" href={REGISTER_URL} ref={registerRef}>
        Register
      </a>
    </div>
  );
}

/*
 * The form posts to Mailchimp for real, into a hidden iframe so the reader
 * stays on the page. The iframe is cross-origin, so its load event says the
 * post finished, not what Mailchimp made of it; the confirmation says the
 * address was sent rather than claiming a subscription.
 */
function Signup(): React.JSX.Element {
  const [state, setState] = useState<SubmitState>({ status: 'idle' });
  const submitted = useRef<string | null>(null);
  const sinkRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (state.status !== 'sending') return;
    const timer = window.setTimeout(() => {
      submitted.current = null;
      setState({ status: 'failed' });
    }, SUBMIT_TIMEOUT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [state.status]);

  // load does not bubble, so React never delegates it to the iframe: listen directly
  useEffect(() => {
    const sink = sinkRef.current;
    if (!sink) return;
    const onLoad = (): void => {
      const email = submitted.current;
      if (email === null) return; // the first, empty load when it mounts
      submitted.current = null;
      setState({ status: 'done', email });
    };
    sink.addEventListener('load', onLoad);
    return () => {
      sink.removeEventListener('load', onLoad);
    };
  }, []);

  // no preventDefault: the browser posts into the iframe, and native validation still runs
  const onSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    const email = String(new FormData(event.currentTarget).get('EMAIL') ?? '').trim();
    if (email === '') return;
    submitted.current = email;
    setState({ status: 'sending' });
  };

  return (
    <form
      action={MAILCHIMP_ACTION}
      className="ph-form"
      method="POST"
      onSubmit={onSubmit}
      target={MAILCHIMP_SINK}
    >
      <iframe aria-hidden className="hidden" name={MAILCHIMP_SINK} ref={sinkRef} title="" />
      <input name="u" type="hidden" value={MAILCHIMP_AUDIENCE.u} />
      <input name="id" type="hidden" value={MAILCHIMP_AUDIENCE.id} />
      <label htmlFor="join">Hear the theme news first</label>
      <div className="ph-field">
        <input
          autoComplete="email"
          disabled={state.status === 'done'}
          id="join"
          inputMode="email"
          name="EMAIL"
          placeholder="you@example.com"
          required
          type="email"
        />
        <button disabled={state.status === 'sending' || state.status === 'done'} type="submit">
          {state.status === 'sending' ? 'Sending' : state.status === 'done' ? 'Sent' : 'Join the list'}
        </button>
      </div>
      <p aria-live="polite" className={`ph-msg${state.status === 'failed' ? ' is-error' : ''}`}>
        {state.status === 'done'
          ? `Sent. We’ll email ${state.email} when the theme is announced.`
          : state.status === 'failed'
            ? 'That did not go through. Try again, or email team@hoohacks.io.'
            : ''}
      </p>
    </form>
  );
}

export function Hero(): React.JSX.Element {
  const refs = {
    hero: useRef<HTMLElement>(null),
    wall: useRef<HTMLCanvasElement>(null),
    shadow: useRef<HTMLCanvasElement>(null),
    under: useRef<HTMLElement>(null),
    year: useRef<HTMLParagraphElement>(null),
    cloth: useRef<HTMLCanvasElement>(null),
    fx: useRef<HTMLCanvasElement>(null),
    zone: useRef<HTMLDivElement>(null),
    bubble: useRef<HTMLParagraphElement>(null),
    hint: useRef<HTMLParagraphElement>(null),
    register: useRef<HTMLAnchorElement>(null),
  };
  const poster = useRef<PosterHandle | null>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const els = Object.fromEntries(Object.entries(refs).map(([k, r]) => [k, r.current]));
    if (Object.values(els).some((el) => !el)) return;
    const logo = new Image();
    logo.src = '/big-logo.png';
    const owl = new Image();
    owl.src = '/glitch-owl.webp';
    const handle = mountPoster(els as unknown as Parameters<typeof mountPoster>[0], { logo, owl });
    poster.current = handle;
    const onJoin = (): void => {
      handle.drop();
    };
    window.addEventListener(JOIN_EVENT, onJoin);
    return () => {
      window.removeEventListener(JOIN_EVENT, onJoin);
      handle.destroy();
      poster.current = null;
    };
    // the refs are stable; the poster mounts once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section aria-label="HooHacks 2027" className="ph-hero" ref={refs.hero}>
      <canvas aria-hidden className="ph-layer ph-wall" ref={refs.wall} />
      <canvas aria-hidden className="ph-layer ph-shadow" ref={refs.shadow} />

      <section className="ph-under" id="join-the-list" ref={refs.under}>
        <p aria-hidden className="ph-year ph-gl" data-t="2027" ref={refs.year}>
          2027
        </p>
        <div className="ph-split">
          <div>
            <h1>Virginia&rsquo;s largest hackathon returns to UVA on March 20 to 21, 2027.</h1>
            <div className="ph-rows">
              <div>
                <span>Dates</span>
                <span className="ph-big">March 20 to 21</span>
              </div>
              <div>
                <span>Theme</span>
                <span className="ph-big ph-gl" data-t="Not announced">
                  Not announced
                </span>
              </div>
            </div>
          </div>
          <div>
            <RegisterCta registerRef={refs.register} />
            <Signup />
          </div>
        </div>
      </section>

      <canvas aria-hidden className="ph-layer ph-cloth" ref={refs.cloth} />
      <canvas aria-hidden className="ph-layer ph-fx" ref={refs.fx} />
      <div aria-hidden className="ph-zone" ref={refs.zone} />
      <p aria-hidden className="ph-bubble" ref={refs.bubble}>
        Peel me
      </p>

      <div className="ph-foot">
        <p className="ph-hint" ref={refs.hint}>
          Grab any part of the poster and pull
        </p>
        <button
          aria-pressed={muted}
          className="ph-mute"
          onClick={() => {
            const next = !muted;
            setMuted(next);
            poster.current?.setMuted(next);
          }}
          type="button"
        >
          {muted ? 'Unmute' : 'Mute'}
        </button>
      </div>
    </section>
  );
}
