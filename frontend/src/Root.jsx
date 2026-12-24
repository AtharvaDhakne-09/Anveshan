import React, { useEffect, useState } from 'react';
import Console from './App.jsx';
import Landing from './landing/Landing.jsx';

const CONSOLE_PATHS = new Set(['/console', '/dashboard', '/app']);

function readRoute() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  return CONSOLE_PATHS.has(path) ? 'console' : 'landing';
}

export default function Root() {
  const [route, setRoute] = useState(readRoute);

  useEffect(() => {
    const onPopState = () => setRoute(readRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.route = route;
    window.scrollTo(0, 0);
  }, [route]);

  return route === 'console' ? <Console /> : <Landing />;
}
