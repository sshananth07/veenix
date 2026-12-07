import { Download, Eye, File, FileImage, FileSpreadsheet, FileText, FolderOpen, Trash2 } from "lucide-react";
import type { ProjectDetail } from "@/lib/projectQuery";
import { deleteProjectFile } from "@/actions/files";
import { formatFileSize } from "@/lib/files";
import { formatDate } from "@/lib/utils";
import { FormDialog } from "@/components/FormDialog";
import { FileUploadDropzone } from "@/components/projects/FileUploadDropzone";
import { FilesCard } from "@/components/projects/FilesCard";
import { Can } from "@/components/RoleGate";

const ICONS: Record<string, { icon: typeof File; tint: string }> = {
  "application/pdf": { icon: FileText, tint: "bg-red-100 text-red-700" },
  "image/png": { icon: FileImage, tint: "bg-blue-100 text-blue-700" },
  "image/jpeg": { icon: FileImage, tint: "bg-blue-100 text-blue-700" },
  "image/webp": { icon: FileImage, tint: "bg-blue-100 text-blue-700" },
  "application/vnd.ms-excel": { icon: FileSpreadsheet, tint: "bg-emerald-100 text-emerald-700" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { icon: FileSpreadsheet, tint: "bg-emerald-100 text-emerald-700" },
};

const ICON_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

export function FilesTab({ project }: { project: ProjectDetail }) {
  const files = project.files;

  if (files.length === 0) {
    return (
      <div className="rounded-xl border border-dashed bg-card px-6 py-14 text-center">
        <FolderOpen className="mx-auto h-9 w-9 text-muted-foreground" />
        <h3 className="mt-3 text-lg font-semibold">No files uploaded yet</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Keep your project documents, drawings, photos and other files in one place.</p>
        <div className="mx-auto mt-6 max-w-md">
          <Can perm="file:write">
            <FileUploadDropzone projectId={project.id} />
          </Can>
        </div>
      </div>
    );
  }

  return (
    <FilesCard projectId={project.id} count={files.length}>
      <ul className="-mx-6 -mb-6 divide-y">
        {files.map((f) => {
          const { icon: Icon, tint } = ICONS[f.contentType] ?? { icon: File, tint: "bg-muted text-muted-foreground" };
          const href = `/api/uploads/file/${f.id}`;
          // Browsers show PDFs and images in a tab; Word and Excel files only download.
          const previewable = f.contentType === "application/pdf" || f.contentType.startsWith("image/");
          return (
            <li key={f.id} className="flex items-center gap-4 px-6 py-3 transition-colors hover:bg-muted/50">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tint}`}>
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <a href={href} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium transition-colors hover:text-primary">
                  {f.name}
                </a>
                <div className="text-xs text-muted-foreground">
                  {formatFileSize(f.size)} · Uploaded {formatDate(f.createdAt)}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {previewable && (
                  <a href={href} target="_blank" rel="noreferrer" className={ICON_BUTTON} aria-label={`Preview ${f.name}`} title="Preview">
                    <Eye className="h-4 w-4" />
                  </a>
                )}
                <a href={`${href}?download=1`} className={ICON_BUTTON} aria-label={`Download ${f.name}`} title="Download">
                  <Download className="h-4 w-4" />
                </a>
                <FormDialog
                  perm="file:write"
                  destructive
                  title={`Delete "${f.name}"?`}
                  description="This cannot be undone."
                  submitLabel="Delete file"
                  action={deleteProjectFile.bind(null, f.id)}
                  trigger={
                    <button className={`${ICON_BUTTON} hover:bg-red-50 hover:text-red-600`} aria-label={`Delete ${f.name}`} title="Delete file">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
    </FilesCard>
  );
}
