import React, { useCallback, useEffect, useRef, useState } from 'react';
import ChainScene from './ChainScene.jsx';
import {
  ArrowUpRight,
  BrandMark,
  ChevronDown,
  ChevronRight,
  ClusterDiagram,
  MixedDiagram,
  PeelingDiagram,
} from './LandingVisuals.jsx';
import './landing.css';
import './landing-paper.css';

const NAV_LINKS = [
  { id: 'story', label: 'Story', anchor: 'chapter-hero' },
  { id: 'method', label: 'Method', anchor: 'method' },
  { id: 'patterns', label: 'Patterns', anchor: 'patterns' },
];

const RAIL_STEPS = [
  { id: 'chapter-hero', label: 'Trace' },
  { id: 'chapter-noise', label: 'Noise' },
  { id: 'chapter-entity', label: 'Resolve' },
  { id: 'chapter-anomaly', label: 'Detect' },
  { id: 'chapter-evidence', label: 'Evidence' },
  { id: 'method', label: 'Method' },
  { id: 'patterns', label: 'Patterns' },
  { id: 'chapter-verdict', label: 'Verdict' },
];

const SCENE_ANCHORS = [
  { id: 'chapter-hero', T: 0 },
  { id: 'chapter-noise', T: 1 },
  { id: 'chapter-entity', T: 2 },
  { id: 'chapter-anomaly', T: 3 },
  { id: 'chapter-evidence', T: 4 },
  { id: 'method', T: 4.28 },
  { id: 'patterns', T: 4.58 },
  { id: 'chapter-verdict', T: 5 },
];

const HERO_STATS = [
  { value: '2,030', label: 'transactions in corpus' },
  { value: '6,847', label: 'unique addresses' },
  { value: '41', label: 'flagged for review' },
  { value: '3', label: 'planted signatures' },
];

const TICKER_ITEMS = [
  'Peeling chain',
  'Common-input cluster',
  'Mixer fan',
  'Whale transfer',
  'Dust storm',
  'Union-Find',
  'IsolationForest',
  '20 ranked alerts',
];

const METHOD_STEPS = [
  {
    title: 'Ingest & normalize',
    body: 'Semicolon-delimited fields are parsed into one clean row per transaction, with totals and counterparty counts computed up front.',
    tech: 'pandas \u2192 ingest.py',
  },
  {
    title: 'Resolve entities',
    body: 'Addresses that appear together as inputs are merged with union-find, collapsing overlapping wallets into a single entity graph.',
    tech: 'NetworkX \u00b7 Union-Find \u00b7 graph.py',
  },
  {
    title: 'Score structure',
    body: 'Seven structural features feed a 200-tree IsolationForest. No labels and no hand-written rules \u2014 only what deviates from normal.',
    tech: 'scikit-learn \u00b7 IsolationForest \u00b7 detect.py',
  },
  {
    title: 'Explain & surface',
    body: 'Top-ranked transactions are translated into plain-English reasons and served to a live analyst console beside the transaction graph.',
    tech: 'FastAPI \u00b7 React \u00b7 api.py',
  },
];

const FEATURES = ['log_amount', 'n_inputs', 'n_outputs', 'out_mean', 'out_var', 'out_cv', 'mixing_score'];

const PATTERNS = [
  {
    index: '01',
    title: 'The peeling chain',
    body: "A wallet forwards almost everything it holds and keeps a sliver as change. Ten hops later the value has moved on \u2014 and the output variance still gives the chain away.",
    tags: ['10 transactions', 'high out_var', '~95% forwarded'],
    Visual: PeelingDiagram,
  },
  {
    index: '02',
    title: 'The common-input cluster',
    body: 'Twenty transactions spend from the same five addresses. Individually they look ordinary. Resolved as an entity, they point to one controller.',
    tags: ['20 transactions', '5 addresses \u2192 1 entity', 'union-find'],
    Visual: ClusterDiagram,
  },
  {
    index: '03',
    title: 'Mixers, whales, and dust',
    body: 'A fan of near-equal outputs. A transfer two orders of magnitude above normal. A storm of tiny inputs. Three different feature boundaries, three ways to stand out.',
    tags: ['15 unusual transactions', 'low out_cv', 'high n_inputs'],
    Visual: MixedDiagram,
  },
];

const MODEL_STATS = [
  { value: '2,030', label: 'transactions scored' },
  { value: '41', label: 'flagged at 2% contamination' },
  { value: '20', label: 'ranked alerts with reasons' },
  { value: '7', label: 'structural features per transaction' },
];

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function Landing() {
  const rootRef = useRef(null);
  const chapterRefs = useRef([]);
  const progressRef = useRef({ T: 0, chapter: 0, progress: 0, storyProgress: 0 });
  const glowRef = useRef(null);
  const stateRef = useRef({ active: 0, activeStep: 0, activeNav: 'story', inStory: true, scrolled: false });

  const [activeChapter, setActiveChapter] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [activeNav, setActiveNav] = useState('story');
  const [inStory, setInStory] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const scrollToId = useCallback((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = prefersReducedMotion();
    const navOffset = window.innerWidth <= 900 ? 64 : 78;
    const isTop = id === 'top' || id === 'chapter-hero' || id === 'story';
    const top = el.getBoundingClientRect().top + window.scrollY - (isTop ? 0 : navOffset);
    window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
    setMenuOpen(false);
  }, []);

  const scrollToStep = useCallback(
    (index) => {
      const step = RAIL_STEPS[index];
      if (step) scrollToId(step.id);
    },
    [scrollToId],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const chapterEls = chapterRefs.current.filter(Boolean);
    const stepEls = RAIL_STEPS.map((step) => ({ ...step, el: document.getElementById(step.id) }));
    const anchorEls = SCENE_ANCHORS.map((anchor) => ({ ...anchor, el: document.getElementById(anchor.id) }));
    const footerEl = root.querySelector('.lp-footer');
    let raf = 0;
    let offsets = { anchors: [], chapters: [], steps: [], footerTop: Number.POSITIVE_INFINITY, maxScroll: 1 };

    const measure = () => {
      const y = window.scrollY;
      const anchors = anchorEls
        .filter((anchor) => anchor.el)
        .map((anchor) => {
          const rect = anchor.el.getBoundingClientRect();
          const top = rect.top + y;
          return { center: top + rect.height * 0.5, T: anchor.T };
        })
        .sort((a, b) => a.center - b.center);

      offsets = {
        anchors,
        chapters: chapterEls.map((el) => {
          const rect = el.getBoundingClientRect();
          return { top: rect.top + y, height: rect.height };
        }),
        steps: stepEls.map((step) => {
          if (!step.el) return -1;
          return step.el.getBoundingClientRect().top + y;
        }),
        footerTop: footerEl ? footerEl.getBoundingClientRect().top + y : Number.POSITIVE_INFINITY,
        maxScroll: Math.max(1, document.documentElement.scrollHeight - window.innerHeight),
      };
    };

    const apply = () => {
      raf = 0;
      const vh = window.innerHeight;
      const y = window.scrollY;
      const overall = clamp01(y / offsets.maxScroll);
      root.style.setProperty('--story-progress', overall.toFixed(4));

      const focus = y + vh * 0.5;
      const anchors = offsets.anchors;
      let T = anchors.length ? anchors[0].T : 0;
      if (anchors.length) {
        if (focus >= anchors[anchors.length - 1].center) {
          T = anchors[anchors.length - 1].T;
        } else if (focus > anchors[0].center) {
          for (let i = 0; i < anchors.length - 1; i++) {
            const a = anchors[i];
            const b = anchors[i + 1];
            if (focus >= a.center && focus <= b.center) {
              const local = clamp01((focus - a.center) / Math.max(1, b.center - a.center));
              const eased = local * local * (3 - 2 * local);
              T = a.T + (b.T - a.T) * eased;
              break;
            }
          }
        }
      }

      const refLine = y + vh * 0.38;
      let active = 0;
      let activeP = 0;
      offsets.chapters.forEach((chapter, i) => {
        if (refLine >= chapter.top) {
          active = i;
          activeP = clamp01((refLine - chapter.top) / Math.max(1, chapter.height));
        }
      });
      active = Math.min(active, Math.max(0, offsets.chapters.length - 1));

      let stepIndex = 0;
      offsets.steps.forEach((top, i) => {
        if (top >= 0 && refLine >= top) stepIndex = i;
      });

      const currentStep = RAIL_STEPS[stepIndex];
      const nextNav = currentStep.id === 'method' || currentStep.id === 'patterns' ? currentStep.id : 'story';
      const nextInStory = y + vh * 0.55 < offsets.footerTop;
      const nextScrolled = y > 14;

      progressRef.current = {
        T: Math.min(5, Math.max(0, T)),
        chapter: active,
        progress: activeP,
        storyProgress: overall,
      };

      const prev = stateRef.current;
      if (prev.active !== active) {
        stateRef.current.active = active;
        setActiveChapter(active);
      }
      if (prev.activeStep !== stepIndex) {
        stateRef.current.activeStep = stepIndex;
        setActiveStep(stepIndex);
      }
      if (prev.activeNav !== nextNav) {
        stateRef.current.activeNav = nextNav;
        setActiveNav(nextNav);
      }
      if (prev.inStory !== nextInStory) {
        stateRef.current.inStory = nextInStory;
        setInStory(nextInStory);
      }
      if (prev.scrolled !== nextScrolled) {
        stateRef.current.scrolled = nextScrolled;
        setScrolled(nextScrolled);
      }
    };

    const requestApply = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const remeasure = () => {
      measure();
      requestApply();
    };

    measure();
    requestApply();
    window.addEventListener('scroll', requestApply, { passive: true });
    window.addEventListener('resize', remeasure);
    window.addEventListener('load', remeasure);
    const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(remeasure) : null;
    if (resizeObserver) resizeObserver.observe(root);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', requestApply);
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('load', remeasure);
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    const glow = glowRef.current;
    if (!glow || prefersReducedMotion()) return undefined;
    let raf = 0;
    let targetX = window.innerWidth * 0.7;
    let targetY = window.innerHeight * 0.4;
    let x = targetX;
    let y = targetY;

    const loop = () => {
      x += (targetX - x) * 0.12;
      y += (targetY - y) * 0.12;
      glow.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      if (Math.abs(targetX - x) > 0.4 || Math.abs(targetY - y) > 0.4) {
        raf = requestAnimationFrame(loop);
      } else {
        raf = 0;
      }
    };

    const onMove = (event) => {
      if (event.pointerType === 'touch') return;
      targetX = event.clientX;
      targetY = event.clientY;
      if (!raf) raf = requestAnimationFrame(loop);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const elements = Array.from(root.querySelectorAll('[data-reveal]'));
    if (!('IntersectionObserver' in window) || prefersReducedMotion()) {
      elements.forEach((el) => el.classList.add('is-visible'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.05, rootMargin: '0px 0px -3% 0px' },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth > 900) setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [menuOpen]);

  const goTo = (event, id) => {
    event.preventDefault();
    scrollToId(id);
  };

  const activeNavIndex = Math.max(0, NAV_LINKS.findIndex((link) => link.id === activeNav));

  return (
    <div className="lp" id="top" ref={rootRef}>
      <a className="lp-skip" href="#story">
        Skip to the story
      </a>

      <div className="lp-progress" aria-hidden="true" />

      <div className="scene-layer" aria-hidden="true">
        <ChainScene progressRef={progressRef} />
        <div className="scene-aurora scene-aurora-a" />
        <div className="scene-aurora scene-aurora-b" />
        <div className="scene-grid" />
        <div className="scene-shade" />
        <div className="scene-grain" />
        <div className="scene-pointer-glow" ref={glowRef} />
      </div>

      <header className={`lp-nav${scrolled ? ' is-scrolled' : ''}${menuOpen ? ' is-open' : ''}`}>
        <div className="lp-nav-shell">
          <a className="lp-brand" href="#top" aria-label="Anveshan - back to top" onClick={(event) => goTo(event, 'top')}>
            <span className="lp-brand-orb">
              <BrandMark size={26} />
            </span>
            <span className="lp-brand-text">
              <span className="lp-brand-word">Anveshan</span>
              <span className="lp-brand-sub">Bitcoin forensics</span>
            </span>
          </a>

          <nav className="lp-nav-links" aria-label="Primary" style={{ '--nav-index': activeNavIndex }}>
            <span className="lp-nav-indicator" aria-hidden="true" />
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.anchor}`}
                className={activeNav === link.id ? 'is-active' : ''}
                aria-current={activeNav === link.id ? 'page' : undefined}
                onClick={(event) => goTo(event, link.anchor)}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="lp-nav-actions">
            <span className="lp-nav-status">
              <span className="lp-status-dot" aria-hidden="true" />
              <span>Live feed</span>
            </span>
            <a className="lp-btn lp-btn-primary lp-btn-compact" href="/console">
              Console
              <ArrowUpRight size={13} />
            </a>
            <button
              type="button"
              className={`lp-menu-toggle${menuOpen ? ' is-open' : ''}`}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span aria-hidden="true" />
              <span aria-hidden="true" />
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="lp-mobile-menu" id="mobile-menu">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.anchor}`}
                className={activeNav === link.id ? 'is-active' : ''}
                onClick={(event) => goTo(event, link.anchor)}
              >
                <span>{link.label}</span>
                <ChevronRight size={15} />
              </a>
            ))}
            <a className="lp-mobile-cta" href="/console" onClick={() => setMenuOpen(false)}>
              Open live console
              <ArrowUpRight size={15} />
            </a>
          </div>
        )}
      </header>

      <aside className={`story-rail${inStory ? '' : ' is-hidden'}`} aria-label="Story progress">
        <ol>
          {RAIL_STEPS.map((step, i) => (
            <li key={step.id}>
              <button
                type="button"
                className={activeStep === i ? 'is-active' : ''}
                onClick={() => scrollToStep(i)}
                aria-label={`Go to ${step.label}`}
                aria-current={activeStep === i ? 'step' : undefined}
              >
                <span className="rail-label">{step.label}</span>
                <span className="rail-index">{String(i + 1).padStart(2, '0')}</span>
                <span className="rail-dot" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <main>
        <div className="story" id="story">
          <section className="chapter chapter-hero" id="chapter-hero" data-chapter="0" ref={(el) => { chapterRefs.current[0] = el; }}>
            <div className="chapter-inner hero-inner">
              <div className="hero-main">
                <p className="kicker hero-kicker">
                  <span className="kicker-dot" aria-hidden="true" />
                  <span>Bitcoin forensic intelligence</span>
                  <span className="kicker-tag">SIH 2026</span>
                </p>
                <h1 className="hero-title">
                  <span className="hero-line">Follow the money.</span>
                  <span className="hero-line hero-line-accent">Find the signal.</span>
                </h1>
                <p className="hero-lede">
                  Anveshan turns raw Bitcoin transactions into resolved entities, ranked anomalies, and
                  evidence an analyst can defend.
                </p>
                <div className="hero-actions">
                  <a className="lp-btn lp-btn-primary lp-btn-large" href="/console">
                    Open live console
                    <ChevronRight size={15} />
                  </a>
                  <button type="button" className="lp-btn lp-btn-ghost lp-btn-large" onClick={() => scrollToId('method')}>
                    Read the method
                    <ChevronDown size={15} />
                  </button>
                </div>
              </div>

              <div className="hero-bottom">
                <div className="hero-stats" aria-label="Corpus at a glance">
                  {HERO_STATS.map((stat) => (
                    <div className="hero-stat" key={stat.label}>
                      <span className="hero-stat-value">{stat.value}</span>
                      <span className="hero-stat-label">{stat.label}</span>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="scroll-cue"
                  onClick={() => scrollToId('chapter-noise')}
                  aria-label="Scroll to the first chapter"
                >
                  <span>Scroll to trace</span>
                  <span className="scroll-cue-line" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>

          <div className="signal-ticker" aria-hidden="true">
            <div className="signal-ticker-track">
              {[0, 1].map((copy) => (
                <div className="signal-ticker-group" key={copy}>
                  {TICKER_ITEMS.map((item) => (
                    <span className="signal-ticker-item" key={`${copy}-${item}`}>
                      {item}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <section
            className="chapter"
            id="chapter-noise"
            data-chapter="1"
            ref={(el) => { chapterRefs.current[1] = el; }}
          >
            <div className="chapter-inner">
              <div className="chapter-grid">
                <div className="chapter-copy">
                  <p className="kicker reveal-up" data-reveal style={{ '--delay': '0ms' }}>
                    <span className="kicker-index">01</span>
                    <span className="kicker-rule" aria-hidden="true" />
                    The noise
                  </p>
                  <h2 className="chapter-title reveal-up" data-reveal style={{ '--delay': '70ms' }}>
                    The chain doesn&apos;t <em>announce</em> its secrets.
                  </h2>
                  <p className="chapter-body reveal-up" data-reveal style={{ '--delay': '140ms' }}>
                    Two thousand transactions. No names. No account numbers. Just addresses, amounts, and
                    timestamps &mdash; a public ledger that records everything and explains nothing.
                  </p>
                  <p className="chapter-note reveal-up" data-reveal style={{ '--delay': '210ms' }}>
                    Every investigation starts with the same question: where is the signal in this?
                  </p>
                </div>

                <aside className="chapter-aside hud reveal-up" data-reveal style={{ '--delay': '210ms' }} aria-label="Ledger snapshot">
                  <div className="hud-head">
                    <span className="hud-dot" aria-hidden="true" />
                    Ledger snapshot
                  </div>
                  <div className="hud-rows">
                    <div className="hud-row">
                      <span>Transactions</span>
                      <strong>2,030</strong>
                    </div>
                    <div className="hud-row">
                      <span>Unique addresses</span>
                      <strong>6,847</strong>
                    </div>
                    <div className="hud-row">
                      <span>Resolved entities</span>
                      <strong>5,555</strong>
                    </div>
                    <div className="hud-row">
                      <span>Labelled identities</span>
                      <strong>0</strong>
                    </div>
                  </div>
                  <div className="hud-foot">Synthetic demo corpus &middot; read-only</div>
                </aside>
              </div>
            </div>
          </section>

          <section
            className="chapter"
            id="chapter-entity"
            data-chapter="2"
            ref={(el) => { chapterRefs.current[2] = el; }}
          >
            <div className="chapter-inner">
              <div className="chapter-grid">
                <div className="chapter-copy">
                  <p className="kicker reveal-up" data-reveal style={{ '--delay': '0ms' }}>
                    <span className="kicker-index">02</span>
                    <span className="kicker-rule" aria-hidden="true" />
                    The entity
                  </p>
                  <h2 className="chapter-title reveal-up" data-reveal style={{ '--delay': '70ms' }}>
                    Wallets are disposable. <em>Behavior</em> isn&apos;t.
                  </h2>
                  <p className="chapter-body reveal-up" data-reveal style={{ '--delay': '140ms' }}>
                    When addresses are spent together, they likely share an owner. Common-input-ownership
                    clustering collapses piles of one-time wallets into a single entity &mdash; and a single story.
                  </p>
                  <ul className="chapter-points reveal-up" data-reveal style={{ '--delay': '210ms' }}>
                    <li>Five input addresses, spent as one</li>
                    <li>Twenty transactions resolved to one controller</li>
                    <li>Union-find keeps the merge fast and inspectable</li>
                  </ul>
                </div>

                <aside className="chapter-aside hud reveal-up" data-reveal style={{ '--delay': '210ms' }} aria-label="Entity resolution result">
                  <div className="hud-head">
                    <span className="hud-dot hud-dot-blue" aria-hidden="true" />
                    Entity resolution
                  </div>
                  <div className="hud-big" aria-hidden="true">
                    <span>5</span>
                    <span className="hud-big-arrow">&rarr;</span>
                    <span className="hud-big-accent">1</span>
                  </div>
                  <p className="hud-big-label">input addresses resolve to one controller</p>
                  <div className="hud-rows">
                    <div className="hud-row">
                      <span>Signal</span>
                      <strong>Common-input ownership</strong>
                    </div>
                    <div className="hud-row">
                      <span>Method</span>
                      <strong>Union-find merge</strong>
                    </div>
                    <div className="hud-row">
                      <span>Result</span>
                      <strong>1 entity &middot; 20 txs</strong>
                    </div>
                  </div>
                </aside>
              </div>
            </div>
          </section>

          <section
            className="chapter"
            id="chapter-anomaly"
            data-chapter="3"
            ref={(el) => { chapterRefs.current[3] = el; }}
          >
            <div className="chapter-inner">
              <div className="chapter-grid">
                <div className="chapter-copy">
                  <p className="kicker reveal-up" data-reveal style={{ '--delay': '0ms' }}>
                    <span className="kicker-index">03</span>
                    <span className="kicker-rule" aria-hidden="true" />
                    The anomaly
                  </p>
                  <h2 className="chapter-title reveal-up" data-reveal style={{ '--delay': '70ms' }}>
                    Anomaly has a <em>shape.</em>
                  </h2>
                  <p className="chapter-body reveal-up" data-reveal style={{ '--delay': '140ms' }}>
                    IsolationForest reads structure, not labels. Peeling chains, equal-output mixers, dust
                    storms, whale transfers &mdash; each leaves a statistical signature across amount, inputs,
                    and outputs.
                  </p>
                  <p className="chapter-features reveal-up" data-reveal style={{ '--delay': '210ms' }}>
                    <span>log_amount</span>
                    <span>n_inputs</span>
                    <span>n_outputs</span>
                    <span>out_mean</span>
                    <span>out_var</span>
                    <span>out_cv</span>
                    <span>mixing_score</span>
                  </p>
                </div>

                <aside className="chapter-aside hud reveal-up" data-reveal style={{ '--delay': '210ms' }} aria-label="What the model sees">
                  <div className="hud-head">
                    <span className="hud-dot hud-dot-coral" aria-hidden="true" />
                    What the model sees
                  </div>
                  <ul className="signal-list">
                    <li>
                      <div className="signal-top">
                        <span className="signal-name">Peeling chain</span>
                        <span className="signal-desc">high output variance</span>
                      </div>
                      <span className="signal-bar" aria-hidden="true"><i style={{ '--w': 0.9, '--bd': 0 }} /></span>
                    </li>
                    <li>
                      <div className="signal-top">
                        <span className="signal-name">Mixer</span>
                        <span className="signal-desc">many equal outputs</span>
                      </div>
                      <span className="signal-bar" aria-hidden="true"><i style={{ '--w': 0.78, '--bd': 1 }} /></span>
                    </li>
                    <li>
                      <div className="signal-top">
                        <span className="signal-name">Whale transfer</span>
                        <span className="signal-desc">50&ndash;500 BTC</span>
                      </div>
                      <span className="signal-bar signal-bar-red" aria-hidden="true"><i style={{ '--w': 0.64, '--bd': 2 }} /></span>
                    </li>
                    <li>
                      <div className="signal-top">
                        <span className="signal-name">Dust storm</span>
                        <span className="signal-desc">20&ndash;40 tiny inputs</span>
                      </div>
                      <span className="signal-bar" aria-hidden="true"><i style={{ '--w': 0.52, '--bd': 3 }} /></span>
                    </li>
                  </ul>
                </aside>
              </div>
            </div>
          </section>

          <section
            className="chapter"
            id="chapter-evidence"
            data-chapter="4"
            ref={(el) => { chapterRefs.current[4] = el; }}
          >
            <div className="chapter-inner">
              <div className="chapter-grid">
                <div className="chapter-copy chapter-copy-evidence">
                  <p className="kicker reveal-up" data-reveal style={{ '--delay': '0ms' }}>
                    <span className="kicker-index">04</span>
                    <span className="kicker-rule" aria-hidden="true" />
                    The evidence
                  </p>
                  <h2 className="chapter-title reveal-up" data-reveal style={{ '--delay': '70ms' }}>
                    A score is not a case. An <em>explanation</em> is.
                  </h2>
                  <p className="chapter-body reveal-up" data-reveal style={{ '--delay': '140ms' }}>
                    Every flagged transaction arrives with a reason an analyst can defend &mdash; which features
                    broke the pattern, by how much, and where to look next.
                  </p>

                  <article className="case-file reveal-up" data-reveal style={{ '--delay': '210ms' }} aria-label="Example ranked alert">
                    <header className="case-file-head">
                      <span className="case-file-kicker">Ranked alert</span>
                      <span className="case-file-rank">Rank 01 / 2,030</span>
                    </header>
                    <div className="case-file-top">
                      <div className="case-amount-wrap">
                        <span className="case-amount">100.00</span>
                        <span className="case-unit">BTC</span>
                      </div>
                      <div className="case-tags">
                        <span className="case-tag case-tag-risk">High risk</span>
                        <span className="case-tag">Top 2%</span>
                      </div>
                    </div>
                    <p className="case-txid">
                      <span className="case-txid-label">txid</span>
                      <span className="case-txid-value" title="691ffbe266b87c16f342b180a1dd24b690c46dec206211b570eea9b729dc9aec">
                        691ffbe266b87c16&hellip;9aec
                      </span>
                    </p>
                    <div className="case-metrics">
                      <div>
                        <span>Inputs</span>
                        <strong>3</strong>
                      </div>
                      <div>
                        <span>Outputs</span>
                        <strong>2</strong>
                      </div>
                      <div>
                        <span>IF score</span>
                        <strong>&minus;0.7760</strong>
                      </div>
                      <div>
                        <span>Flag</span>
                        <strong className="case-flag">Anomaly</strong>
                      </div>
                    </div>
                    <div className="case-reason">
                      <span className="case-reason-label">Why it was flagged</span>
                      <p>
                        Unusually high amount: 100.00 BTC (100&times; dataset mean). High output variance:
                        2,025.0 against a dataset average of 9.31.
                      </p>
                    </div>
                  </article>
                </div>
              </div>
            </div>
          </section>

          <div className="paper-band">
            <section id="method" className="paper-section method-section" aria-labelledby="method-title">
              <div className="paper-inner">
                <div className="section-head">
                  <div>
                    <p className="paper-kicker reveal-up" data-reveal>
                      01 / The method
                    </p>
                    <h2 id="method-title" className="paper-title reveal-up" data-reveal style={{ '--delay': '70ms' }}>
                      From raw transaction to <em>reasoned alert.</em>
                    </h2>
                  </div>
                  <p className="paper-lede reveal-up" data-reveal style={{ '--delay': '140ms' }}>
                    A thin, inspectable pipeline: four stages, deterministic at every step, and an alert that
                    can always be traced back to the feature that caused it.
                  </p>
                </div>

                <div className="method-grid">
                  <ol className="method-steps">
                    {METHOD_STEPS.map((step, i) => (
                      <li
                        className="method-step reveal-up"
                        data-reveal
                        key={step.title}
                        style={{ '--delay': `${i * 70}ms` }}
                      >
                        <span className="step-index">{String(i + 1).padStart(2, '0')}</span>
                        <div className="step-main">
                          <h3>{step.title}</h3>
                          <p>{step.body}</p>
                          <p className="step-tech">{step.tech}</p>
                        </div>
                      </li>
                    ))}
                  </ol>

                  <aside className="code-card reveal-up" data-reveal style={{ '--delay': '180ms' }} aria-label="IsolationForest configuration">
                    <div className="code-card-head">
                      <span className="code-card-dot" aria-hidden="true" />
                      <span className="code-file">detect.py</span>
                      <span className="code-meta">IsolationForest</span>
                    </div>
                    <pre className="code-block"><code>
                      <span className="tok-key">iso</span> = <span className="tok-fn">IsolationForest</span>(
                      {'\n'}    n_estimators=<span className="tok-num">200</span>,
                      {'\n'}    contamination=<span className="tok-num">0.02</span>,   <span className="tok-com"># expect ~2% anomalies</span>
                      {'\n'}    random_state=<span className="tok-num">42</span>,
                      {'\n'}    n_jobs=<span className="tok-num">-1</span>,
                      {'\n'})
                      {'\n\n'}df[<span className="tok-str">&quot;anomaly_score&quot;</span>] = iso.<span className="tok-fn">fit_predict</span>(X)   <span className="tok-com"># anomaly</span>
                      {'\n'}df[<span className="tok-str">&quot;if_score&quot;</span>] = iso.<span className="tok-fn">score_samples</span>(X)      <span className="tok-com"># more anomalous</span>
                    </code></pre>
                    <div className="code-card-foot">
                      <span className="code-foot-label">Feature vector</span>
                      <div className="feature-list">
                        {FEATURES.map((feature) => (
                          <code key={feature}>{feature}</code>
                        ))}
                      </div>
                    </div>
                  </aside>
                </div>
              </div>
            </section>

            <section id="patterns" className="paper-section patterns-section" aria-labelledby="patterns-title">
              <div className="paper-inner">
                <div className="section-head">
                  <div>
                    <p className="paper-kicker reveal-up" data-reveal>
                      02 / Planted signatures
                    </p>
                    <h2 id="patterns-title" className="paper-title reveal-up" data-reveal style={{ '--delay': '70ms' }}>
                      Three patterns, <em>hidden in plain sight.</em>
                    </h2>
                  </div>
                  <p className="paper-lede reveal-up" data-reveal style={{ '--delay': '140ms' }}>
                    The demo corpus hides known typologies among 2,030 transactions. The model is never told
                    where they are; it only sees structure.
                  </p>
                </div>

                <div className="pattern-rows">
                  {PATTERNS.map((pattern, i) => {
                    const Diagram = pattern.Visual;
                    return (
                      <article
                        className={`pattern-row reveal-up${i % 2 === 1 ? ' is-flipped' : ''}`}
                        data-reveal
                        key={pattern.index}
                        style={{ '--delay': `${i * 60}ms` }}
                      >
                        <div className="pattern-copy">
                          <span className="pattern-index">{pattern.index}</span>
                          <h3>{pattern.title}</h3>
                          <p>{pattern.body}</p>
                          <div className="pattern-tags">
                            {pattern.tags.map((tag) => (
                              <span className="pattern-tag" key={tag}>{tag}</span>
                            ))}
                          </div>
                        </div>
                        <figure className="pattern-visual">
                          <Diagram />
                        </figure>
                      </article>
                    );
                  })}
                </div>

                <div className="model-strip reveal-up" data-reveal>
                  {MODEL_STATS.map((stat) => (
                    <div className="model-stat" key={stat.label}>
                      <span className="model-stat-value">{stat.value}</span>
                      <span className="model-stat-label">{stat.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          <section
            className="chapter chapter-finale"
            id="chapter-verdict"
            data-chapter="5"
            ref={(el) => { chapterRefs.current[5] = el; }}
          >
            <div className="chapter-inner finale-inner">
              <div className="finale-copy">
                <p className="kicker reveal-up" data-reveal style={{ '--delay': '0ms' }}>
                  <span className="kicker-index">05</span>
                  <span className="kicker-rule" aria-hidden="true" />
                  From ledger to evidence
                </p>
                <h2 className="finale-title reveal-up" data-reveal style={{ '--delay': '70ms' }}>
                  Turn the chain into a <em>case.</em>
                </h2>
                <p className="finale-body reveal-up" data-reveal style={{ '--delay': '140ms' }}>
                  Anveshan runs the full forensic loop &mdash; live feed, entity graph, anomaly detection, and
                  an analyst console that shows its work.
                </p>
                <div className="finale-actions reveal-up" data-reveal style={{ '--delay': '210ms' }}>
                  <a className="lp-btn lp-btn-primary lp-btn-large" href="/console">
                    Open live console
                    <ChevronRight size={15} />
                  </a>
                  <button type="button" className="lp-btn lp-btn-ghost lp-btn-large" onClick={() => scrollToId('method')}>
                    Explore the method
                    <ChevronDown size={15} />
                  </button>
                </div>
                <ul className="finale-notes reveal-up" data-reveal style={{ '--delay': '280ms' }}>
                  <li>Read-only analysis</li>
                  <li>Explainable by design</li>
                  <li>Local prototype</li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="lp-footer">
        <div className="footer-inner">
          <div className="footer-top">
            <div className="footer-brand">
              <a className="lp-brand" href="#top" aria-label="Anveshan - back to top" onClick={(event) => goTo(event, 'top')}>
                <span className="lp-brand-orb">
                  <BrandMark size={26} />
                </span>
                <span className="lp-brand-text">
                  <span className="lp-brand-word">Anveshan</span>
                  <span className="lp-brand-sub">Bitcoin forensics</span>
                </span>
              </a>
              <p>Bitcoin forensic intelligence for analysts who need to show their work.</p>
            </div>

            <div className="footer-cols">
              <div className="footer-col">
                <span className="footer-col-title">Explore</span>
                <a href="#chapter-hero" onClick={(event) => goTo(event, 'chapter-hero')}>Story</a>
                <a href="#method" onClick={(event) => goTo(event, 'method')}>Method</a>
                <a href="#patterns" onClick={(event) => goTo(event, 'patterns')}>Patterns</a>
                <a href="/console">Live console</a>
              </div>
              <div className="footer-col">
                <span className="footer-col-title">Built with</span>
                <span>Python &middot; FastAPI</span>
                <span>NetworkX &middot; scikit-learn</span>
                <span>React &middot; Three.js</span>
              </div>
            </div>
          </div>

          <div className="footer-bottom">
            <span>&copy; 2026 Anveshan &middot; SIH 2026 prototype</span>
            <span>Demo corpus is synthetic. Read-only monitoring. No wallet custody.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
