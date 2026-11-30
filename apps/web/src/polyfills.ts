import "core-js/stable";
import "core-js/proposals/explicit-resource-management";

if (process.env.NODE_ENV === "production") {
  // Production
} else {
  // Development and test
  Error["stackTraceLimit"] = Infinity;
}
