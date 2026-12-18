import {
  BookOpen,
  Bookmark,
  Building2,
  Camera,
  Code2,
  Compass,
  Folder,
  Layers,
  Mountain,
  Palette,
  Type,
} from 'lucide-react';

export const COLLECTION_ICON_OPTIONS = [
  { id: 'folder', label: 'Folder' },
  { id: 'building', label: 'Architecture' },
  { id: 'mountain', label: 'Landscape' },
  { id: 'layers', label: 'Systems' },
  { id: 'type', label: 'Typography' },
  { id: 'palette', label: 'Craft' },
  { id: 'camera', label: 'Photography' },
  { id: 'book', label: 'Reading' },
  { id: 'code', label: 'Engineering' },
  { id: 'compass', label: 'Inspiration' },
] as const;

export const COLLECTION_COLOR_OPTIONS = [
  { hex: '#1d4ed8', label: 'Cobalt' },
  { hex: '#0f766e', label: 'Teal' },
  { hex: '#2f6f5e', label: 'Pine' },
  { hex: '#9a4d32', label: 'Clay' },
  { hex: '#3f3f46', label: 'Graphite' },
  { hex: '#51606f', label: 'Slate' },
  { hex: '#8b5e34', label: 'Ochre' },
  { hex: '#2b6cb0', label: 'Fjord' },
] as const;

interface CollectionIconProps {
  name: string | null | undefined;
  color?: string | null;
  className?: string;
}

export function CollectionIcon({ name, color, className = 'w-4 h-4' }: CollectionIconProps) {
  const style = color ? { color } : undefined;
  switch (name) {
    case 'building':
      return <Building2 className={className} style={style} aria-hidden="true" />;
    case 'mountain':
      return <Mountain className={className} style={style} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} style={style} aria-hidden="true" />;
    case 'type':
      return <Type className={className} style={style} aria-hidden="true" />;
    case 'palette':
      return <Palette className={className} style={style} aria-hidden="true" />;
    case 'camera':
      return <Camera className={className} style={style} aria-hidden="true" />;
    case 'book':
      return <BookOpen className={className} style={style} aria-hidden="true" />;
    case 'code':
      return <Code2 className={className} style={style} aria-hidden="true" />;
    case 'compass':
      return <Compass className={className} style={style} aria-hidden="true" />;
    case 'bookmark':
      return <Bookmark className={className} style={style} aria-hidden="true" />;
    default:
      return <Folder className={className} style={style} aria-hidden="true" />;
  }
}
