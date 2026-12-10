import { FolderOpen, Type } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { useScopedT } from "@/contexts/I18nContext";
import type { AxcutDocument } from "@/lib/ai-edition/schema";
import { useProjectStore } from "@/lib/ai-edition/store/projectStore";
import { CaptionsPane } from "../CaptionsPane";
import { LibraryPanel } from "../LibraryPanel";
import { VideoEffectsPane } from "../RightPanes";
import styles from "./EditorShellV4.module.css";
import type { WorkspaceTab } from "./EditorTopBar";

/** Navigation changes the visible tools; all editing still uses the existing actions. */
export function WorkspacePanel({
	tab,
	onAdd,
	editDocument,
	onAddText,
	onManageMedia,
}: {
	tab: WorkspaceTab;
	onAdd: (assetId: string) => Promise<void>;
	editDocument: (edit: (doc: AxcutDocument) => AxcutDocument) => Promise<void>;
	onAddText: () => void;
	onManageMedia: () => void;
}) {
	const t = useScopedT("editor");
	const hasDocument = useProjectStore((state) => Boolean(state.document));
	if (tab === "captions") return <CaptionsPane />;
	if (tab === "effects") return <VideoEffectsPane />;
	if (tab === "text")
		return (
			<section className={styles.workspaceTools} aria-label={t("workspace.text")}>
				<h2>{t("workspace.text")}</h2>
				<Tooltip content={t("workspace.addText")}>
					<button
						type="button"
						className={styles.iconBtn}
						aria-label={t("workspace.addText")}
						disabled={!hasDocument}
						onClick={onAddText}
					>
						<Type size={20} />
					</button>
				</Tooltip>
				<p>{t("workspace.textHint")}</p>
			</section>
		);
	return (
		<LibraryPanel
			key={tab}
			section={tab}
			onAdd={onAdd}
			editDocument={editDocument}
			headerAction={
				<Tooltip content={t("workspace.manageMedia")}>
					<button
						type="button"
						className={styles.iconBtn}
						aria-label={t("workspace.manageMedia")}
						onClick={onManageMedia}
					>
						<FolderOpen size={16} />
					</button>
				</Tooltip>
			}
		/>
	);
}
