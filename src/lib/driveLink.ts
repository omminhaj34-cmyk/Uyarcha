const driveId = "[A-Za-z0-9_-]{1,200}";
const urlParts = /^https:\/\/(drive\.google\.com|docs\.google\.com)(\/[^?#\s\\]*)(?:\?([^#\s\\]*))?(?:#[^\s\\]*)?$/i;
const filePath = new RegExp(`^/file/(?:u/[0-9]+/)?d/(${driveId})(?:/(?:view|preview|edit))?/?$`);
const folderPath = new RegExp(`^/drive/(?:u/[0-9]+/)?folders/(${driveId})/?$`);
const documentPath = new RegExp(`^/(document|spreadsheets|presentation)/(?:u/[0-9]+/)?d/(${driveId})(?:/(?:view|preview|edit))?/?$`);
const idParameter = new RegExp(`(?:^|&)id=(${driveId})(?:&|$)`);
const resourceKeyParameter = new RegExp(`(?:^|&)resourcekey=(${driveId})(?:&|$)`);

export const DRIVE_LINK_MAX_LENGTH = 2048;
export const DRIVE_LINK_ERROR = "Enter a valid HTTPS Google Drive file, folder, Docs, Sheets, or Slides link.";

export function normalizeDriveLink(input: string | null | undefined) {
  const value = input?.trim();
  if (!value || value.length > DRIVE_LINK_MAX_LENGTH) return null;
  const parts = value.match(urlParts);
  if (!parts) return null;
  const [, host, path, query = ""] = parts;
  let link: string;
  if (host.toLowerCase() === "drive.google.com") {
    const folder = path.match(folderPath)?.[1];
    const file = path.match(filePath)?.[1] ?? (/^\/(?:open|uc)\/?$/.test(path) ? query.match(idParameter)?.[1] : undefined);
    if (folder) link = `https://drive.google.com/drive/folders/${folder}`;
    else if (file) link = `https://drive.google.com/file/d/${file}/view`;
    else return null;
  } else {
    const document = path.match(documentPath);
    if (!document) return null;
    link = `https://docs.google.com/${document[1]}/d/${document[2]}/view`;
  }
  const resourceKey = query.match(resourceKeyParameter)?.[1];
  return resourceKey ? `${link}?resourcekey=${resourceKey}` : link;
}
