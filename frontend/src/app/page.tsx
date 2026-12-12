"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Code2,
  Database,
  Layers,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { AquariumCanvas } from "@/components/ui/AquariumCanvas";

const QUICK_QUESTIONS = [
  "Which region generated the highest revenue?",
  "Show monthly sales trends",
  "Detect anomalies in orders.csv",
];

type ShowcaseTab = "sql" | "charts" | "anomalies";

const BENTO_FEATURES = [
  {
    num: "01",
    icon: Database,
    title: "Multi-CSV & DuckDB Engine",
    desc: "Zero-copy Parquet materialization with automatic currency, date, and join-key normalization across uploaded tables.",
    meta: "50-Row Instant Preview • Health Scoring",
    span: "md:col-span-2",
  },
  {
    num: "02",
    icon: ShieldCheck,
    title: "AST-Guarded Live SQL",
    desc: "Every generated query is parsed by sqlglot to block non-SELECT operations before hitting the sandbox.",
    meta: "Read-Only AST • Editable Runner",
    span: "md:col-span-1",
  },
  {
    num: "03",
    icon: Activity,
    title: "Deterministic ML Outliers",
    desc: "Modified Z-Score & IsolationForest compute statistical anomalies first—the LLM explains why, never guesses numbers.",
    meta: "SciPy + Scikit-Learn",
    span: "md:col-span-1",
  },
  {
    num: "04",
    icon: BarChart3,
    title: "Interactive Plotly & Forecasting",
    desc: "Auto-selected bar, spline, donut, scatter, and histogram charts with inline chat rendering and trend forecasting.",
    meta: "5-Tab Inspector • PNG & CSV Export",
    span: "md:col-span-2",
  },
];

const PIPELINE_STEPS = [
  {
    step: "Stage 01",
    title: "Ingest & Profile",
    desc: "CSVs or PostgreSQL/SQLite tables are validated, cleaned, and profiled into Parquet-backed DuckDB views.",
    icon: Layers,
  },
  {
    step: "Stage 02",
    title: "Plan, Guard & Execute",
    desc: "LangGraph routes intent, sqlglot verifies read-only AST, and DuckDB executes with a 2-retry self-healing loop.",
    icon: Terminal,
  },
  {
    step: "Stage 03",
    title: "Synthesize & Visualize",
    desc: "Structured insights, interactive Plotly specs, ML anomaly scores, and executable SQL stream directly to your chat.",
    icon: Sparkles,
  },
];

export default function LandingPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [phIdx, setPhIdx] = useState(0);
  const [typedPh, setTypedPh] = useState("");
  const [activeTab, setActiveTab] = useState<ShowcaseTab>("sql");

  const rootRef = useRef<HTMLDivElement>(null);
  const heroSectionRef = useRef<HTMLElement>(null);
  const heroLayerRef = useRef<HTMLDivElement>(null);
  const promptLayerRef = useRef<HTMLFormElement>(null);
  const showcaseCardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = QUICK_QUESTIONS[phIdx];
    let c = 0;
    const t = setInterval(() => {
      c += 1;
      setTypedPh(target.slice(0, c));
      if (c >= target.length) {
        clearInterval(t);
        setTimeout(() => setPhIdx((p) => (p + 1) % QUICK_QUESTIONS.length), 1800);
      }
    }, 38);
    return () => clearInterval(t);
  }, [phIdx]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      // Top scroll-camera progress bar
      gsap.to(".gsap-scroll-progress", {
        scaleX: 1,
        ease: "none",
        scrollTrigger: {
          trigger: root,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.25,
        },
      });

      // Entrance choreography
      gsap.fromTo(
        ".gsap-nav-item",
        { y: -18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.55, stagger: 0.06, ease: "power3.out" }
      );

      gsap.fromTo(
        ".gsap-hero-word",
        { y: 28, opacity: 0, rotateX: -35 },
        {
          y: 0,
          opacity: 1,
          rotateX: 0,
          duration: 0.7,
          stagger: 0.055,
          delay: 0.1,
          ease: "power4.out",
        }
      );

      gsap.fromTo(
        ".gsap-hero-sub",
        { y: 16, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.55, delay: 0.35, ease: "power3.out" }
      );

      gsap.fromTo(
        ".gsap-prompt-box",
        { y: 24, opacity: 0, scale: 0.95 },
        { y: 0, opacity: 1, scale: 1, duration: 0.65, delay: 0.42, ease: "back.out(1.3)" }
      );

      gsap.fromTo(
        ".gsap-chip-item",
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, stagger: 0.07, delay: 0.55, ease: "power2.out" }
      );

      // Camera dive-out on Hero as user scrolls down
      if (heroSectionRef.current) {
        gsap.to(heroSectionRef.current, {
          scale: 0.9,
          y: -50,
          opacity: 0.18,
          ease: "none",
          scrollTrigger: {
            trigger: heroSectionRef.current,
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        });
      }

      // 3D Camera Tilt-in on Showcase Device
      if (showcaseCardRef.current) {
        gsap.fromTo(
          showcaseCardRef.current,
          { rotateX: 16, scale: 0.88, y: 70, opacity: 0.35 },
          {
            rotateX: 0,
            scale: 1,
            y: 0,
            opacity: 1,
            ease: "power2.out",
            scrollTrigger: {
              trigger: showcaseCardRef.current,
              start: "top 88%",
              end: "center 55%",
              scrub: 0.8,
            },
          }
        );
      }

      // Bento Grid 3D Staggered Camera Reveal
      gsap.fromTo(
        ".gsap-bento-card",
        { y: 48, opacity: 0, rotateX: 8, scale: 0.96 },
        {
          y: 0,
          opacity: 1,
          rotateX: 0,
          scale: 1,
          duration: 0.7,
          stagger: 0.12,
          ease: "power3.out",
          scrollTrigger: {
            trigger: ".gsap-bento-grid",
            start: "top 80%",
            once: true,
          },
        }
      );

      // Pipeline Progress Line Scrub + Stage Pop
      gsap.fromTo(
        ".gsap-pipeline-line",
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: ".gsap-pipeline-section",
            start: "top 75%",
            end: "center 50%",
            scrub: 0.6,
          },
        }
      );

      gsap.fromTo(
        ".gsap-pipeline-card",
        { y: 36, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.65,
          stagger: 0.15,
          ease: "power3.out",
          scrollTrigger: {
            trigger: ".gsap-pipeline-section",
            start: "top 78%",
            once: true,
          },
        }
      );

      // Final CTA Camera Rise
      gsap.fromTo(
        ".gsap-cta-card",
        { y: 40, scale: 0.95, opacity: 0 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 0.7,
          ease: "power3.out",
          scrollTrigger: {
            trigger: ".gsap-cta-card",
            start: "top 85%",
            once: true,
          },
        }
      );
    }, root);

    // Smooth mouse-driven 3D parallax on Hero
    const xHero = heroLayerRef.current
      ? gsap.quickTo(heroLayerRef.current, "x", { duration: 0.6, ease: "power3.out" })
      : null;
    const yHero = heroLayerRef.current
      ? gsap.quickTo(heroLayerRef.current, "y", { duration: 0.6, ease: "power3.out" })
      : null;
    const xPrompt = promptLayerRef.current
      ? gsap.quickTo(promptLayerRef.current, "x", { duration: 0.5, ease: "power3.out" })
      : null;
    const yPrompt = promptLayerRef.current
      ? gsap.quickTo(promptLayerRef.current, "y", { duration: 0.5, ease: "power3.out" })
      : null;
    const rotY = promptLayerRef.current
      ? gsap.quickTo(promptLayerRef.current, "rotationY", { duration: 0.6, ease: "power3.out" })
      : null;
    const rotX = promptLayerRef.current
      ? gsap.quickTo(promptLayerRef.current, "rotationX", { duration: 0.6, ease: "power3.out" })
      : null;

    const onMove = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      xHero?.(nx * -18);
      yHero?.(ny * -14);
      xPrompt?.(nx * 24);
      yPrompt?.(ny * 16);
      rotY?.(nx * 5);
      rotX?.(ny * -4);
    };

    window.addEventListener("pointermove", onMove);
    return () => {
      window.removeEventListener("pointermove", onMove);
      ctx.revert();
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim() || QUICK_QUESTIONS[phIdx];
    window.dispatchEvent(new Event("aquarium:gulp"));
    setTimeout(() => {
      router.push(`/workspace?prompt=${encodeURIComponent(q)}`);
    }, 350);
  };

  return (
    <div
      ref={rootRef}
      className="min-h-screen flex flex-col relative overflow-x-hidden text-[#04242e]"
    >
      <AquariumCanvas fishCount={30} />

      {/* Top Scroll Camera Progress Bar */}
      <div className="fixed top-0 left-0 right-0 z-50 h-[3px] bg-white/20">
        <div className="gsap-scroll-progress h-full w-full origin-left scale-x-0 accent-gradient" />
      </div>

      {/* Sticky Glass Header */}
      <header className="sticky top-0 z-40 px-6 h-16 flex items-center justify-between max-w-6xl w-full mx-auto">
        <Link
          href="/"
          className="gsap-nav-item font-bold text-base tracking-tight text-[#04242e] glass-panel rounded-full px-4 py-1.5"
        >
          StrataAI
        </Link>

        <nav className="gsap-nav-item hidden md:flex items-center gap-1 glass-panel rounded-full px-1.5 py-1 text-xs font-medium">
          <Link href="/workspace" className="rounded-full px-3.5 py-1 hover:bg-white/40 transition">
            AI Chat
          </Link>
          <Link
            href="/workspace?view=datasets"
            className="rounded-full px-3.5 py-1 hover:bg-white/40 transition"
          >
            Datasets
          </Link>
          <Link
            href="/workspace?view=dashboard"
            className="rounded-full px-3.5 py-1 hover:bg-white/40 transition"
          >
            Dashboard
          </Link>
        </nav>

        <div className="gsap-nav-item flex items-center gap-2.5">
          <Link
            href="/auth"
            className="glass-panel rounded-full px-4 py-1.5 text-xs font-semibold text-[#04242e] hover:bg-white/40 transition"
          >
            Sign In
          </Link>
          <Link
            href="/workspace"
            className="inline-flex items-center gap-1.5 rounded-full accent-gradient px-4 py-1.5 text-xs font-semibold text-white shadow-md hover:brightness-110 transition"
          >
            Open Workspace <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {/* SECTION 1: Hero Viewport */}
      <section
        ref={heroSectionRef}
        className="relative z-10 min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center px-4 text-center pb-12 will-change-transform"
      >
        <div ref={heroLayerRef} className="will-change-transform flex flex-col items-center">
          <h1 className="text-4xl sm:text-6xl font-semibold tracking-[-0.03em] max-w-3xl leading-[1.08] text-[#04242e] [text-shadow:0_1px_2px_rgba(255,255,255,0.65)] flex flex-wrap justify-center gap-x-3">
            {"Ask StrataAI anything about your data".split(" ").map((word, idx) => (
              <span key={idx} className="gsap-hero-word inline-block">
                {word}
              </span>
            ))}
          </h1>

          <p className="gsap-hero-sub mt-4 text-sm sm:text-base text-[#04242e]/85 max-w-lg font-medium">
            Upload CSVs or connect PostgreSQL/SQLite. Get AST-verified SQL, interactive charts, and
            statistical anomaly explanations.
          </p>
        </div>

        <form
          ref={promptLayerRef}
          onSubmit={handleSubmit}
          className="gsap-prompt-box will-change-transform mt-8 flex w-full max-w-[620px] items-center gap-2 rounded-[22px] border border-white/75 bg-white/35 p-2 pl-3 shadow-[0_18px_40px_-20px_rgba(0,70,90,0.45),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-md"
        >
          <button
            type="button"
            title="Upload CSVs"
            onClick={() => router.push("/workspace?view=datasets")}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/60 text-[#04242e] hover:bg-white/90 transition"
          >
            <Plus className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              window.dispatchEvent(new Event("aquarium:bubble"));
            }}
            placeholder={typedPh || "Which region generated the highest revenue?"}
            className="h-10 min-w-0 flex-1 bg-transparent px-1.5 text-[15px] font-medium text-[#04242e] placeholder-[#04242e]/70 outline-none"
          />

          <button
            type="submit"
            aria-label="Analyze"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full accent-gradient text-white shadow-md hover:brightness-110 transition"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => router.push(`/workspace?prompt=${encodeURIComponent(q)}`)}
              className="gsap-chip-item glass-panel rounded-full px-3.5 py-1.5 text-xs font-medium text-[#04242e] hover:bg-white/50 transition"
            >
              {q}
            </button>
          ))}
        </div>

        <a
          href="#showcase"
          className="mt-12 inline-flex items-center gap-1.5 text-xs font-semibold text-[#04242e]/75 hover:text-[#04242e] transition animate-bounce"
        >
          Scroll to explore the engine <ArrowDown className="h-3.5 w-3.5" />
        </a>
      </section>

      {/* SECTION 2: 3D Camera Perspective Interactive Showcase */}
      <section id="showcase" className="relative z-10 px-4 sm:px-6 py-20 max-w-5xl w-full mx-auto">
        <div className="text-center mb-10">
          <span className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0b4757]">
            <Terminal className="h-3.5 w-3.5" /> Live Analytical Engine
          </span>
          <h2 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-[#04242e]">
            Built for verifiable data intelligence
          </h2>
          <p className="mt-2 text-sm text-[#04242e]/80 max-w-xl mx-auto">
            Inspect the actual SQL, run it live in DuckDB, or explore statistical outliers—no black-box
            hallucinations.
          </p>
        </div>

        <div
          ref={showcaseCardRef}
          className="will-change-transform rounded-[28px] border border-white/75 bg-white/32 backdrop-blur-xl p-5 sm:p-7 shadow-[0_30px_80px_rgba(4,36,46,0.22),inset_0_1px_0_rgba(255,255,255,0.85)]"
        >
          {/* Interactive Preview Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/45">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0b4757]" />
              <span className="text-xs font-bold text-[#04242e]">
                StrataAI Inspector Preview
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-full bg-white/35 p-1 border border-white/55">
              {(
                [
                  { id: "sql", label: "SQL Sandbox", icon: Code2 },
                  { id: "charts", label: "Plotly Visuals", icon: BarChart3 },
                  { id: "anomalies", label: "Anomaly ML", icon: Activity },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? "accent-gradient text-white shadow-sm"
                        : "text-[#04242e]/80 hover:text-[#04242e]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Tab Body */}
          <div className="mt-5">
            {activeTab === "sql" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
                <div className="rounded-2xl bg-[#04242e]/95 border border-white/20 p-4 text-left font-mono text-xs text-cyan-100 shadow-inner">
                  <div className="flex items-center justify-between text-[10px] text-emerald-300 mb-2">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> sqlglot AST Verified (SELECT-only)
                    </span>
                    <span>14.2ms</span>
                  </div>
                  <pre className="overflow-x-auto leading-relaxed">{`SELECT c.region,
  SUM(o.revenue) AS total_revenue
FROM orders o
JOIN customers c
  ON o.customer_id = c.customer_id
GROUP BY c.region
ORDER BY total_revenue DESC;`}</pre>
                </div>
                <div className="space-y-3 text-left">
                  <h3 className="text-lg font-bold text-[#04242e]">
                    Multi-CSV Joins & Live Execution
                  </h3>
                  <p className="text-xs sm:text-sm text-[#04242e]/85 leading-relaxed">
                    Every natural-language question compiles into DuckDB SQL, passes strict AST
                    validation, and can be edited and re-executed live inside the workspace.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="rounded-xl bg-white/40 border border-white/60 p-3">
                      <p className="text-[11px] font-semibold text-[#0b4757]">Asia-Pacific</p>
                      <p className="text-lg font-bold text-[#04242e]">$61,100</p>
                    </div>
                    <div className="rounded-xl bg-white/40 border border-white/60 p-3">
                      <p className="text-[11px] font-semibold text-[#0b4757]">North America</p>
                      <p className="text-lg font-bold text-[#04242e]">$44,400</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "charts" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
                <div className="rounded-2xl bg-white/35 border border-white/60 p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-[#04242e]">
                    <span>Revenue by Region</span>
                    <span className="text-[11px] font-medium text-[#0b4757]">Interactive Plotly</span>
                  </div>
                  {[
                    { label: "Asia-Pacific", pct: "100%", val: "$61.1k", color: "bg-[#0b4757]" },
                    { label: "North America", pct: "73%", val: "$44.4k", color: "bg-[#0891b2]" },
                    { label: "Europe", pct: "26%", val: "$15.6k", color: "bg-[#0d9488]" },
                    { label: "Latin America", pct: "4%", val: "$390", color: "bg-[#38bdf8]" },
                  ].map((bar) => (
                    <div key={bar.label} className="space-y-1">
                      <div className="flex justify-between text-[11px] font-semibold text-[#04242e]">
                        <span>{bar.label}</span>
                        <span>{bar.val}</span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-white/45 overflow-hidden">
                        <div className={`h-full rounded-full ${bar.color}`} style={{ width: bar.pct }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2.5 text-left">
                  <h3 className="text-lg font-bold text-[#04242e]">
                    Inline Charts + 1-Click Type Switching
                  </h3>
                  <p className="text-xs sm:text-sm text-[#04242e]/85 leading-relaxed">
                    Charts render directly inside the AI Chat and Executive Dashboard, with instant
                    switching between Bar, Spline Line, Donut, Scatter, and Histogram views.
                  </p>
                </div>
              </div>
            )}

            {activeTab === "anomalies" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
                <div className="space-y-2.5">
                  <div className="rounded-2xl bg-white/45 border border-rose-300/70 p-4 text-left">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#04242e]">Order ORD-1018</span>
                      <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                        Z-Score 133.69
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#04242e]/80">
                      Quantity <strong>500</strong> vs median <strong>4.5</strong> • Flagged by
                      Modified Z-Score & IsolationForest.
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/45 border border-amber-300/70 p-4 text-left">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#04242e]">Order ORD-1026</span>
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                        Z-Score 52.75
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#04242e]/80">
                      Quantity <strong>200</strong> yielding $120 revenue at 80% discount.
                    </p>
                  </div>
                </div>
                <div className="space-y-2.5 text-left">
                  <h3 className="text-lg font-bold text-[#04242e]">
                    Zero-Guessing Statistical Outlier Engine
                  </h3>
                  <p className="text-xs sm:text-sm text-[#04242e]/85 leading-relaxed">
                    Scikit-learn IsolationForest and SciPy Modified Z-Score detect anomalies
                    deterministically in Python before the LLM writes business explanations.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: Staggered 3D Bento Grid */}
      <section className="relative z-10 px-4 sm:px-6 py-16 max-w-5xl w-full mx-auto">
        <div className="text-center mb-10">
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#04242e]">
            What StrataAI Provides
          </h2>
          <p className="mt-2 text-sm text-[#04242e]/80">
            Production engineering from ingestion to explainable insights.
          </p>
        </div>

        <div className="gsap-bento-grid grid grid-cols-1 md:grid-cols-3 gap-4 [perspective:1000px]">
          {BENTO_FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.num}
                className={`gsap-bento-card glass-panel rounded-[24px] p-6 flex flex-col justify-between transition-transform duration-300 hover:-translate-y-1 ${f.span}`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="h-10 w-10 rounded-2xl accent-gradient text-white flex items-center justify-center shadow-sm">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="font-mono text-xs font-bold text-[#0b4757]/60">{f.num}</span>
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-[#04242e]">{f.title}</h3>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#04242e]/80 leading-relaxed">
                    {f.desc}
                  </p>
                </div>
                <p className="mt-5 pt-3 border-t border-white/40 text-[11px] font-semibold text-[#0b4757]">
                  {f.meta}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: Scroll-Scrubbed 3-Stage Pipeline */}
      <section className="gsap-pipeline-section relative z-10 px-4 sm:px-6 py-16 max-w-5xl w-full mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#04242e]">
            How Every Question Executes
          </h2>
        </div>

        <div className="relative">
          <div className="hidden md:block absolute top-8 left-12 right-12 h-0.5 bg-white/35 overflow-hidden">
            <div className="gsap-pipeline-line h-full w-full origin-left accent-gradient" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 relative z-10">
            {PIPELINE_STEPS.map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.step} className="gsap-pipeline-card glass-panel rounded-[24px] p-6">
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-10 rounded-full accent-gradient text-white flex items-center justify-center shadow-md shrink-0">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0b4757]">
                      {s.step}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-[#04242e]">{s.title}</h3>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#04242e]/80 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 5: Final Launchpad CTA */}
      <section className="relative z-10 px-4 sm:px-6 pt-8 pb-24 max-w-4xl w-full mx-auto">
        <div className="gsap-cta-card glass-panel rounded-[28px] p-8 sm:p-10 text-center">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#04242e]">
            Ready to analyze your datasets?
          </h2>
          <p className="mt-2 text-sm text-[#04242e]/80 max-w-md mx-auto">
            Upload your CSVs or start with our sample e-commerce dataset in the interactive
            workspace.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-2 rounded-full accent-gradient px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-lg hover:brightness-110 transition"
            >
              Launch Workspace <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/workspace?view=dashboard"
              className="glass-panel rounded-full px-6 py-2.5 text-xs sm:text-sm font-semibold text-[#04242e] hover:bg-white/50 transition"
            >
              View Executive Dashboard
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
