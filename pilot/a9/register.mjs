// Loaded with: node --import <this file> <build>/pilot/a9/main.js   (STUDIO_BUILD_ROOT must be set)
import { register } from "node:module";

register("./hooks.mjs", import.meta.url);
