{
  description = "ticket-2-task-manager: system-level toolchain for development";

  # Everything a contributor (human or agent) needs from the OS lives here.
  # Nothing is expected on the host PATH; enter with `nix develop` or direnv.
  # Project-level (npm) dependencies stay in package.json / pnpm-lock.yaml.

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "aarch64-darwin" "x86_64-darwin" "x86_64-linux" "aarch64-linux" ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in {
      devShells = forAll (pkgs: {
        default = pkgs.mkShell {
          packages = [
            pkgs.nodejs_26          # current LTS; runtime for pnpm, WXT, scripts/demo-server.mjs
            pkgs.pnpm               # pnpm 12 self-switches to package.json "packageManager"
            pkgs.git
            pkgs.gh                 # GitHub CLI: issues, PRs, HTTPS credential helper
            pkgs.playwright-driver.browsers  # Chromium for extension smoke tests
            pkgs.actionlint         # lints .github/workflows locally
          ];

          # Point npm `playwright` at nix-provided browsers instead of downloading.
          # Keep the npm playwright version equal to pkgs.playwright-driver.version.
          PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
          PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "1";
          PLAYWRIGHT_NIX_VERSION = pkgs.playwright-driver.version;

          shellHook = ''
            echo "t2tm shell: node $(node --version), pnpm $(pnpm --version), playwright-driver ${pkgs.playwright-driver.version}"
          '';
        };
      });
    };
}
