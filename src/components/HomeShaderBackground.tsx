import {
  Component,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { GrainGradient } from '@paper-design/shaders-react';
import type { ThemeMode } from '../lib/theme.ts';

interface ShaderBoundaryProps {
  children: ReactNode;
}

interface ShaderBoundaryState {
  hasError: boolean;
}

class ShaderErrorBoundary extends Component<ShaderBoundaryProps, ShaderBoundaryState> {
  state: ShaderBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ShaderBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Gracefully fall back to static canvas background if WebGL throws.
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

const DARK_COLORS = ['#4f4f4f', '#000000', '#3b3b3b', '#000000'];
const LIGHT_COLORS = ['#d8d8d8', '#f5f5f5', '#e4e4e4', '#f5f5f5'];

function canUseWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

function getShaderMaxPixelCount(): number {
  if (typeof navigator === 'undefined') return 1280 * 720;
  const cores = navigator.hardwareConcurrency;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (
    (typeof cores === 'number' && cores > 0 && cores <= 4) ||
    (typeof mem === 'number' && mem > 0 && mem <= 4)
  ) {
    return 1280 * 720;
  }
  return 1600 * 900;
}

interface HomeShaderBackgroundProps {
  theme: ThemeMode;
  contained?: boolean;
  paused?: boolean;
  staticOnReducedMotion?: boolean;
  maxPixelCountOverride?: number;
  onReady?: () => void;
}

function HomeShaderBackgroundInner({
  theme,
  contained = false,
  paused = false,
  staticOnReducedMotion = false,
  maxPixelCountOverride,
  onReady,
}: HomeShaderBackgroundProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [supported, setSupported] = useState(false);
  const [ready, setReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    if ((reducedMotion && !staticOnReducedMotion) || !canUseWebGL()) return;
    setSupported(true);
    const raf = window.requestAnimationFrame(() => {
      setReady(true);
      onReady?.();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [reducedMotion, staticOnReducedMotion, onReady]);

  useEffect(() => {
    if (!supported || contextLost) return;
    const node = containerRef.current;
    if (!node) return;
    const canvas = node.querySelector('canvas');
    if (!canvas) return;
    const onLost = (event: Event) => {
      event.preventDefault();
      setContextLost(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    return () => canvas.removeEventListener('webglcontextlost', onLost);
  }, [supported, contextLost]);

  const glAttrs = useMemo<WebGLContextAttributes>(
    () => ({
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    }),
    []
  );

  const defaultMaxPixelCount = useMemo(() => getShaderMaxPixelCount(), []);
  const maxPixelCount = maxPixelCountOverride ?? defaultMaxPixelCount;

  const isDark = theme === 'dark';
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const colorBack = isDark ? '#000000' : '#f5f5f5';
  const targetOpacityClass = contained
    ? 'opacity-100'
    : isDark
      ? 'opacity-55'
      : 'opacity-75';
  const effectiveSpeed = paused || reducedMotion ? 0 : 0.85;

  if ((reducedMotion && !staticOnReducedMotion) || !supported || contextLost) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className={
        contained
          ? 'absolute inset-0 z-0 pointer-events-none overflow-hidden select-none'
          : 'fixed inset-0 z-0 pointer-events-none overflow-hidden select-none'
      }
      style={{ contain: 'strict' }}
    >
      <div
        ref={containerRef}
        className={`w-full h-full transition-opacity duration-500 ease-out motion-reduce:transition-none ${
          ready ? targetOpacityClass : 'opacity-0'
        }`}
        style={{ transform: 'translateZ(0)' }}
      >
        <ShaderErrorBoundary>
          <GrainGradient
            style={{ width: '100%', height: '100%', display: 'block' }}
            colors={colors}
            colorBack={colorBack}
            speed={effectiveSpeed}
            scale={2.24}
            shape="wave"
            softness={0.56}
            intensity={0.64}
            noise={0.25}
            minPixelRatio={1}
            maxPixelCount={maxPixelCount}
            webGlContextAttributes={glAttrs}
          />
        </ShaderErrorBoundary>
      </div>
    </div>
  );
}

export const HomeShaderBackground = memo(HomeShaderBackgroundInner);
export default HomeShaderBackground;
