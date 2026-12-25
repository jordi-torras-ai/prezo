export interface Frame { x: number; y: number; width: number; height: number; rotation: number }
export interface ImageArea { id: string; label: string; x: number; y: number; width: number; height: number }
export interface SlideConfig { id: string; source: string; template: string; frame: Frame; backgroundOpacity: number; attention?: string[]; imageAreas?: Record<string, ImageArea[]> }
export interface TemplateDefinition { label: string; file: string; slots: string[] }
export type LogoPosition = 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export interface LogoConfig { src: string; alt: string; position: LogoPosition; width: number; margin: number }
export interface PresentationConfig {
  version: 1; title: string; subtitle?: string; theme: 'midnight' | 'paper' | 'forest'; branding: boolean; tagline: string;
  logo?: LogoConfig;
  slideBackgroundOpacity: number;
  background: { pattern: 'grid' | 'dots' | 'none'; image?: string; mode: 'fixed' | 'canvas' };
  transition: { duration: number; contextPause: number; betweenDetails: 'context' | 'direct' };
  entrance?: { duration: number; stagger: number };
  home: Frame; slides: SlideConfig[]; templates?: Record<string, TemplateDefinition>;
}
export interface PlayerSlide extends SlideConfig { title: string }
export interface PlayerData extends Omit<PresentationConfig, 'slides' | 'templates'> { slides: PlayerSlide[] }
