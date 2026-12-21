import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DriveResourceLink } from "@/components/StudyResources";

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("opens a Drive link safely and tracks only resource type and placement after consent", () => {
  const tag = vi.fn();
  vi.stubGlobal("gtag", tag);
  const url = "https://drive.google.com/file/d/PrivateLookingId/view?resourcekey=0-TestKey";
  render(<DriveResourceLink note={{ external_url: url, category_kind: "textbooks" }} source="catalog" />);
  const link = screen.getByRole("link", { name: "External download" });
  expect(link).toHaveAttribute("href", url);
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "nofollow noopener noreferrer");
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
  expect(tag).not.toHaveBeenCalled();
  localStorage.setItem("uyarcha_cookie_consent", "accepted");
  fireEvent.click(link);
  expect(tag).toHaveBeenCalledWith("event", "note_drive_click", expect.objectContaining({ source: "catalog", resource_type: "textbooks" }));
  expect(JSON.stringify(tag.mock.calls)).not.toContain("PrivateLookingId");
  expect(JSON.stringify(tag.mock.calls)).not.toContain("0-TestKey");
});

it("retains legacy resource metadata without rendering a file link", () => {
  render(<DriveResourceLink note={{ external_url: null, category_kind: "notes" }} source="resource" />);
  expect(screen.getByText("Google Drive link unavailable")).toBeVisible();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
