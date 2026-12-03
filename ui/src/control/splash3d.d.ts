export interface SplashOptions {
  freezeAt?: number | null;
  sound?: boolean;
  parent?: Element;
  signal?: AbortSignal | null;
  onLive?: (() => void) | null;
}

export function playSplash(opts?: SplashOptions): Promise<void>;
