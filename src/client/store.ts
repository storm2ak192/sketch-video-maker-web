import {
  DEFAULT_OPTIONS,
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  QUALITIES,
  type AnimationOptions,
} from "@/lib/animation";

// Local storage of projects and exported videos, replacing the original app's
// D1 database and R2 bucket: everything stays in this browser (IndexedDB).

export interface Project {
  id: string;
  name: string;
  imageType: string;
  options: AnimationOptions;
  createdAt: string;
  updatedAt: string;
}

export interface VideoExport {
  id: string;
  projectId: string;
  contentType: string;
  width: number;
  height: number;
  durationSeconds: number;
  sizeBytes: number;
  createdAt: string;
}

interface ProjectRow extends Project {
  imageBlob: Blob;
}

interface ExportRow extends VideoExport {
  blob: Blob;
}

const DB_NAME = "sketch-video-maker";
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("projects")) {
        db.createObjectStore("projects", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("exports")) {
        const store = db.createObjectStore("exports", { keyPath: "id" });
        store.createIndex("projectId", "projectId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function tx<T>(
  storeNames: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => void,
  collect: () => T,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(storeNames, mode);
        transaction.oncomplete = () => resolve(collect());
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
        run(transaction);
      }),
  );
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const now = () => new Date().toISOString();

function toProject(row: ProjectRow): Project {
  const { imageBlob: _blob, ...project } = row;
  return project;
}

function toExport(row: ExportRow): VideoExport {
  const { blob: _blob, ...item } = row;
  return item;
}

/** A project name from a file name: "beach-day.png" → "beach-day". */
function nameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").trim();
  return (base || "Untitled").slice(0, 120);
}

export async function listProjects(): Promise<Project[]> {
  const rows = await openDb().then((db) =>
    requestValue(
      db.transaction("projects").objectStore("projects").getAll(),
    ),
  );
  return (rows as ProjectRow[])
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(toProject);
}

export async function getProject(id: string): Promise<Project | null> {
  const row = await openDb().then((db) =>
    requestValue(db.transaction("projects").objectStore("projects").get(id)),
  );
  return row ? toProject(row as ProjectRow) : null;
}

export async function getProjectPage(
  id: string,
): Promise<{ project: Project; exports: VideoExport[] } | null> {
  const project = await getProject(id);
  if (!project) return null;
  return { project, exports: await listExports(id) };
}

/** Checks the image, stores it, and returns the new project's id. */
export async function createProjectFromImage(file: File): Promise<string> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new Error("Choose a JPG or PNG image.");
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Images must be 10 MB or smaller.");
  }
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (!png.every((b, i) => head[i] === b) && !jpeg) {
    throw new Error("Choose a JPG or PNG image.");
  }
  const at = now();
  const row: ProjectRow = {
    id: crypto.randomUUID(),
    name: nameFromFile(file.name),
    imageType: file.type,
    imageBlob: file,
    options: { ...DEFAULT_OPTIONS },
    createdAt: at,
    updatedAt: at,
  };
  await tx(
    ["projects"],
    "readwrite",
    (t) => void t.objectStore("projects").put(row),
    () => undefined,
  );
  return row.id;
}

async function updateProject(
  id: string,
  change: (row: ProjectRow) => void,
): Promise<Project> {
  let updated: Project | null = null;
  await tx(
    ["projects"],
    "readwrite",
    (t) => {
      const store = t.objectStore("projects");
      store.get(id).onsuccess = (event) => {
        const row = (event.target as IDBRequest<ProjectRow>).result;
        if (!row) return;
        change(row);
        row.updatedAt = now();
        store.put(row);
        updated = toProject(row);
      };
    },
    () => undefined,
  );
  if (!updated) throw new Error("Project not found");
  return updated;
}

export function renameProject(id: string, name: string): Promise<Project> {
  const trimmed = name.trim();
  if (!trimmed) return Promise.reject(new Error("Give it a name"));
  return updateProject(id, (row) => {
    row.name = trimmed.slice(0, 120);
  });
}

export function saveOptions(
  id: string,
  options: AnimationOptions,
): Promise<Project> {
  return updateProject(id, (row) => {
    row.options = options;
  });
}

export async function deleteProject(id: string): Promise<void> {
  await tx(
    ["projects", "exports"],
    "readwrite",
    (t) => {
      t.objectStore("projects").delete(id);
      const index = t.objectStore("exports").index("projectId");
      index.getAllKeys(id).onsuccess = (event) => {
        for (const key of (event.target as IDBRequest<IDBValidKey[]>)
          .result) {
          t.objectStore("exports").delete(key);
        }
      };
    },
    () => undefined,
  );
  imageUrls.delete(id);
}

export async function listExports(projectId: string): Promise<VideoExport[]> {
  const rows = await openDb().then((db) =>
    requestValue(
      db.transaction("exports").objectStore("exports").index("projectId").getAll(projectId),
    ),
  );
  return (rows as ExportRow[])
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(toExport);
}

export async function createExport(
  projectId: string,
  file: File,
  quality: keyof typeof QUALITIES,
  durationSeconds: number,
): Promise<VideoExport> {
  const { width, height } = QUALITIES[quality];
  const at = now();
  const row: ExportRow = {
    id: crypto.randomUUID(),
    projectId,
    contentType: file.type.split(";")[0] || "video/webm",
    width,
    height,
    durationSeconds,
    sizeBytes: file.size,
    blob: file,
    createdAt: at,
  };
  await tx(
    ["exports", "projects"],
    "readwrite",
    (t) => {
      t.objectStore("exports").put(row);
      const store = t.objectStore("projects");
      store.get(projectId).onsuccess = (event) => {
        const project = (event.target as IDBRequest<ProjectRow>).result;
        if (project) {
          project.updatedAt = at;
          store.put(project);
        }
      };
    },
    () => undefined,
  );
  return toExport(row);
}

export async function deleteExport(id: string): Promise<void> {
  await tx(
    ["exports"],
    "readwrite",
    (t) => void t.objectStore("exports").delete(id),
    () => undefined,
  );
  exportUrls.delete(id);
}

// Object URLs for stored blobs, cached per id for the page session.

const imageUrls = new Map<string, string>();
const exportUrls = new Map<string, string>();

export async function getImageUrl(projectId: string): Promise<string> {
  const cached = imageUrls.get(projectId);
  if (cached) return cached;
  const row = await openDb().then((db) =>
    requestValue(
      db.transaction("projects").objectStore("projects").get(projectId),
    ),
  );
  if (!row) throw new Error("Project not found");
  const url = URL.createObjectURL((row as ProjectRow).imageBlob);
  imageUrls.set(projectId, url);
  return url;
}

export async function getExportUrl(id: string): Promise<string> {
  const cached = exportUrls.get(id);
  if (cached) return cached;
  const row = await openDb().then((db) =>
    requestValue(db.transaction("exports").objectStore("exports").get(id)),
  );
  if (!row) throw new Error("Export not found");
  const url = URL.createObjectURL((row as ExportRow).blob);
  exportUrls.set(id, url);
  return url;
}
