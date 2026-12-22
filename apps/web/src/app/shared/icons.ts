import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleExclamationPoint,
  DraftingCompass,
  Copy,
  Ellipsis,
  File,
  FileCode,
  FileDiff,
  FileMinus,
  FilePlus,
  FileSymlink,
  Folder,
  FoldVertical,
  GitBranch,
  GitCompareArrows,
  House,
  Image,
  Info,
  Keyboard,
  ListChecks,
  Lock,
  Maximize2,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  NotebookText,
  Reply,
  Search,
  Send,
  ThumbsUp,
  Trash,
  UnfoldVertical,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide';

/** A lucide icon: its SVG elements and their attributes. */
export type IconNode = readonly (readonly [
  tag: string,
  attrs: Readonly<Record<string, string | number | undefined>>,
])[];

/**
 * The icons of the app (lucide, DESIGN.md: 16 px with a 1.75 stroke, 14 px inside chips and metadata), by what
 * they mean here. Add a name here before using a new icon, so one meaning keeps one drawing.
 */
export const ICONS = {
  /** The list of changes, where the wordmark is out of reach. */
  home: House,
  walkthrough: NotebookText,
  diff: FileDiff,
  code: FileCode,
  /** A change whose latest version is a plan (add-plan-phase D2). */
  plan: DraftingCompass,
  spec: ListChecks,
  design: BookOpenText,
  feedback: MessageSquare,
  comment: MessageSquarePlus,
  branch: GitBranch,
  compare: GitCompareArrows,
  node: Workflow,
  image: Image,
  agent: Bot,
  check: Check,
  close: X,
  copy: Copy,
  'open-tab': ArrowUpRight,
  next: ArrowRight,
  up: ChevronUp,
  down: ChevronDown,
  more: Ellipsis,
  reply: Reply,
  send: Send,
  search: Search,
  delete: Trash,
  logout: LogOut,
  keys: Keyboard,
  lock: Lock,
  info: Info,
  alert: CircleExclamationPoint,
  /** The author's recommended option of a quick decision (never the owner's pick). */
  recommended: ThumbsUp,
  // The Changes tab and the diff (code & diff builder).
  'file-added': FilePlus,
  'file-deleted': FileMinus,
  'file-renamed': FileSymlink,
  /** A file the story refers to that the change does not touch (add-plan-phase D6). */
  'file-unchanged': File,
  folder: Folder,
  expand: ChevronRight,
  unfold: UnfoldVertical,
  fold: FoldVertical,
  'view-large': Maximize2,
  'zoom-in': ZoomIn,
  'zoom-out': ZoomOut,
} as const satisfies Record<string, IconNode>;

/** The name of an icon of {@link ICONS}. */
export type IconName = keyof typeof ICONS;
