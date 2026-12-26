/**
 * Generate copy-only photo sorters. Named folders are strict: a script may
 * run at the event root (inside the named subfolder) or in that exact folder,
 * but never falls back from a missing file to an unrelated parent file.
 */
interface SorterPick {
  folderName?: string | null;
  originalFilename?: string | null;
}

const RAW_EXTENSIONS = ["CR2", "CR3", "NEF", "ARW", "DNG", "RAF", "ORF", "RW2"];

// Reject rather than silently rename shell/path metacharacters. A transformed
// name can match a different original, which is worse than skipping a photo.
function segment(value: unknown): string | null {
  if (typeof value !== "string" || !value || value !== value.trim() ||
      value === "." || value === ".." || value.endsWith(".") || /[\x00-\x1f"%&|<>^!\x60$;\\/:*?]/.test(value) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(value)) return null;
  return value;
}

function entries(picks: SorterPick[], raw: boolean, windows: boolean) {
  const list: { folder: string; file: string }[] = [];
  let skipped = 0;
  for (const pick of picks) {
    const folder = segment(pick.folderName || "All Photos");
    const file = segment(pick.originalFilename);
    if (!folder || !file) { skipped++; continue; }
    const candidates = [file];
    if (raw) {
      const stem = file.replace(/\.[^.]+$/, "");
      for (const ext of RAW_EXTENSIONS) {
        candidates.push(stem + "." + ext);
        if (!windows) candidates.push(stem + "." + ext.toLowerCase());
      }
    }
    const seen = new Set<string>();
    for (const candidate of candidates) {
      const key = windows ? candidate.toLowerCase() : candidate;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ folder, file: candidate });
    }
  }
  return { list, skipped };
}

export function buildMacCommand(title: string, picks: SorterPick[], total: number, includeRaw: boolean) {
  const { list, skipped } = entries(picks, includeRaw, false);
  const safeTitle = title.replace(/[\r\n]/g, " ");
  const lines = [
    "#!/bin/bash",
    "# EventFold Original Photo Sorter - " + safeTitle,
    "# Selected: " + picks.length + " / " + total,
    'cd "$(dirname "$0")" || exit 1',
    "MATCH_FOUND=0",
    "SELECTED_COPIED=0",
    // A named subfolder always wins, even if a specific photo is missing.
    'resolve_source() {',
    '  local folder="$1"',
    '  if [ "$folder" = "All Photos" ]; then printf ".";',
    '  elif [ -d "$folder" ]; then printf "%s" "$folder";',
    '  elif [ "$(basename "$PWD")" = "$folder" ]; then printf ".";',
    '  else return 1; fi',
    '}',
    'check_match() {',
    '  local src',
    '  src=$(resolve_source "$1") || return 0',
    '  if [ -f "$src/$2" ]; then MATCH_FOUND=$((MATCH_FOUND+1)); fi',
    '}',
    ...list.map(({folder,file}) => 'check_match "'+folder+'" "'+file+'"'),
    'if [ "$MATCH_FOUND" -eq 0 ]; then',
    '  echo "ERROR: No exact matching photos found in the expected folder. Nothing was copied."',
    '  exit 1',
    'fi',
    'copy_selected() {',
    '  local src dest="Selected"',
    '  src=$(resolve_source "$1") || return 0',
    '  [ -f "$src/$2" ] || return 0',
    '  if [ "$src" != "." ]; then dest="Selected/$1"; fi',
    '  mkdir -p "$dest"',
    '  cp -n "$src/$2" "$dest/" && SELECTED_COPIED=$((SELECTED_COPIED+1))',
    '}',
    ...list.map(({folder,file}) => 'copy_selected "'+folder+'" "'+file+'"'),
    'echo "Copied to Selected/: $SELECTED_COPIED files (originals untouched)."',
    'echo "Missing files were skipped; no unrelated parent files were copied."',
  ];
  if (skipped) lines.splice(5, 0, "echo \""+skipped+" selected filename(s) contain unsupported path characters and were skipped.\"");
  return lines.join("\n") + "\n";
}

export function buildWindowsBat(title: string, picks: SorterPick[], total: number, includeRaw: boolean) {
  const { list, skipped } = entries(picks, includeRaw, true);
  const safeTitle = title.replace(/["%&|<>^!\r\n\x60$;()]/g, "");
  const lines = [
    "@echo off",
    "chcp 65001 >nul",
    "setlocal EnableExtensions DisableDelayedExpansion",
    'cd /d "%~dp0" || exit /b 1',
    'for %%D in ("%CD%") do set "CURRENT_FOLDER=%%~nxD"',
    "echo EventFold Original Photo Sorter - "+safeTitle,
    "echo Client selected "+picks.length+" of "+total+" photos",
    "set /a MATCH_FOUND=0",
    "set /a SEL_COUNT=0",
    ...list.map(({folder,file}) => 'call :check_match "'+folder+'" "'+file+'"'),
    "if %MATCH_FOUND% EQU 0 (",
    '  echo ERROR: No exact matching photos found in the expected folder. Nothing was copied.',
    "  pause",
    "  exit /b 1",
    ")",
    ...list.map(({folder,file}) => 'call :copy_selected "'+folder+'" "'+file+'"'),
    "echo Done! Copied %SEL_COUNT% files to Selected. Originals remain untouched.",
    "echo Missing files were skipped; no unrelated parent files were copied.",
    "pause",
    "exit /b 0",
    "",
    ":resolve_source",
    'set "SOURCE_DIR="',
    'set "DEST_DIR=Selected"',
    'if /I "%~1"=="All Photos" (',
    '  set "SOURCE_DIR=."',
    '  exit /b 0',
    ')',
    'if exist "%~1\\" (',
    '  set "SOURCE_DIR=%~1"',
    '  set "DEST_DIR=Selected\\%~1"',
    '  exit /b 0',
    ')',
    'if /I "%CURRENT_FOLDER%"=="%~1" set "SOURCE_DIR=."',
    'exit /b 0',
    "",
    ":check_match",
    'call :resolve_source "%~1"',
    'if not defined SOURCE_DIR exit /b 0',
    'if exist "%SOURCE_DIR%\\%~2\\" exit /b 0',
    'if exist "%SOURCE_DIR%\\%~2" set /a MATCH_FOUND+=1',
    'exit /b 0',
    "",
    ":copy_selected",
    'call :resolve_source "%~1"',
    'if not defined SOURCE_DIR exit /b 0',
    'if not exist "%SOURCE_DIR%\\%~2" exit /b 0',
    'if exist "%SOURCE_DIR%\\%~2\\" exit /b 0',
    'if not exist "%DEST_DIR%" mkdir "%DEST_DIR%"',
    'copy /Y "%SOURCE_DIR%\\%~2" "%DEST_DIR%\\" >nul && set /a SEL_COUNT+=1',
    'exit /b 0',
  ];
  if (skipped) lines.splice(7, 0, "echo "+skipped+" selected filename(s) contain unsupported path characters and were skipped.");
  return lines.join("\r\n") + "\r\n";
}
