import React from 'react';
import { createButton } from '@gluestack-ui/button';
import { createPressable } from '@gluestack-ui/pressable';
import { UIIcon } from '@gluestack-ui/icon/lib/index.web.jsx';
import {
  ArrowLeft, Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, Clapperboard,
  Clock3, Download, Ellipsis, Flame, House, Lock, LockOpen, Mic, Play, Radio, Search, SlidersHorizontal, Square, Star, Ticket, Volume2, X
} from 'lucide-react';

// Use native button behavior for forms, focus, keyboard navigation and Android WebView.
const ButtonRoot = React.forwardRef(function ButtonRoot({
  children, type = 'button', disabled, onPress, onClick,
  states, dataSet, onPressIn, onPressOut, onHoverIn, onHoverOut, ...props
}, ref) {
  return <button {...props} ref={ref} type={type} disabled={disabled} onClick={onClick || onPress}>{children}</button>;
});

const GluestackButton = createButton({ Root: ButtonRoot, Text: 'span', Group: 'div', Spinner: 'span', Icon: UIIcon });
const GluestackPressable = createPressable({ Root: ButtonRoot });

export function Button(props) {
  return <GluestackButton {...props} data-ui="button" />;
}

export function Pressable(props) {
  return <GluestackPressable {...props} data-ui="pressable" />;
}

const icons = {
  play: Play, home: House, new: Flame, series: Clapperboard, search: Search,
  bookmark: Bookmark, check: Check, back: ArrowLeft, next: ChevronRight, prev: ChevronLeft,
  down: ChevronDown, install: Download, lock: Lock, unlock: LockOpen, audio: Volume2, source: Radio, clear: X,
  mic: Mic, stop: Square, more: Ellipsis, filter: SlidersHorizontal, history: Clock3, ticket: Ticket, star: Star
};

export function Icon({ name }) {
  return <UIIcon as={icons[name]} className="icon" size={24} aria-hidden="true" />;
}
