import { useEffect, useRef } from 'react';
import { blockTileURL, grainURL } from './poster/art';
import './details.css';

const BASICS = [
  { k: 'Where', v: 'University of Virginia, Charlottesville VA' },
  { k: 'Length', v: '24 hours' },
  { k: 'Cost', v: 'Free. Food, workshops, and swag are covered.' },
  { k: 'Who', v: 'Any student, any major. No coding experience needed.' },
  { k: 'Dates', v: 'March 20 to 21, 2027, Saturday and Sunday' },
];

const QUESTIONS: { q: string; a: React.ReactNode }[] = [
  {
    q: 'Do I need a team?',
    a: 'No. Teams can have 1 to 4 people, and there is a team formation workshop before hacking starts.',
  },
  { q: 'Who can attend?', a: 'Undergraduate, graduate, and high school students aged 18 or over.' },
  { q: 'What does it cost?', a: 'Nothing. There is no ticket or fee.' },
  {
    q: 'When is it?',
    a: 'March 20 to 21, 2027, at UVA. The theme has not been announced yet, and the mailing list hears it first.',
  },
  {
    q: 'I have another question.',
    a: (
      <>
        Email <a href="mailto:team@hoohacks.io">team@hoohacks.io</a> and we will get back to you.
      </>
    ),
  },
];

/** Below the poster: a cinder block wall, with the details pasted up on two sheets of paper. */
export function Details(): React.JSX.Element {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    ref.current?.style.setProperty('--dt-grain', grainURL(1400, 7));
    ref.current?.style.setProperty('--dt-wall', blockTileURL());
  }, []);

  return (
    <section className="dt-band" id="about" ref={ref}>
      <div className="dt-wrap">
        <h2>HooHacks 2027</h2>
        <p className="dt-lede">
          24 hours of building at the University of Virginia, free for every student and open to any
          major. HooHacks is run by students at UVA, and 800+ students attend. We also host Ideathon,
          a smaller event on tech and entrepreneurship, and Estimathon, a team estimation contest run
          with Jane Street: 30 minutes, 13 questions, closest guesses win.
        </p>
        <div className="dt-sheets">
          <div className="dt-sheet dt-a">
            <h3>The basics</h3>
            <dl>
              {BASICS.map((row) => (
                <div key={row.k}>
                  <dt>{row.k}</dt>
                  <dd>{row.v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="dt-sheet dt-b" id="faq">
            <h3>Questions</h3>
            <div className="dt-qa">
              {QUESTIONS.map((item) => (
                <div key={item.q}>
                  <b>{item.q}</b>
                  <p>{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
