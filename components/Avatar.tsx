// Avatar redondo com a inicial do Muse, na cor dele.

export const AVATAR_BG: Record<string, string> = {
  rosa: "bg-pink-400",
  azul: "bg-blue-400",
  cinza: "bg-gray-400",
};

export const BUBBLE_BG: Record<string, string> = {
  rosa: "bg-pink-200",
  azul: "bg-blue-200",
  cinza: "bg-gray-200",
};

export default function Avatar({
  name,
  color,
  size = "md",
}: {
  name: string;
  color: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "lg" ? "h-14 w-14 text-2xl" : size === "sm" ? "h-7 w-7 text-xs" : "h-9 w-9 text-sm";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${AVATAR_BG[color] ?? "bg-gray-400"} ${sizeClass}`}
      aria-label={name}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}
