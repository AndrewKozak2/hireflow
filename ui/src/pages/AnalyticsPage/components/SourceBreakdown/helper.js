export const getSourceColor = (source) => {
  switch (source) {
    case "Djinni":
      return "#22c55e";
    case "DOU":
      return "#3b82f6";
    case "LinkedIn":
      return "#4f46e5";
    case "Manual":
      return "#9ca3af";
    case "Referral":
      return "#de941c";
    case "Email":
      return "#14b8a6";
    default:
      // Unknown sources get a mid slate, not near-black: a donut with one
      // unknown source used to render as a solid black ring.
      return "#64748b";
  }
};

export const formatSourceName = (source) => {
  if (!source) return "";
  if (source.toLowerCase() === "dou") return "DOU";
  if (source.toLowerCase() === "linkedin") return "LinkedIn";

  const formatted = source.split("_").join(" ");
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};
