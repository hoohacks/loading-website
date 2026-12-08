import React from 'react';
import ReactDOMClient from 'react-dom/client';
import singleSpaReact from 'single-spa-react';
import { Details } from './details';
import { Hero } from './hero';

function Landing(): React.JSX.Element {
  return (
    <main>
      <Hero />
      <Details />
    </main>
  );
}

export const { bootstrap, mount, unmount } = singleSpaReact({
  React,
  ReactDOMClient,
  rootComponent: Landing,
  errorBoundary() {
    return <></>;
  },
});
