{
  description = "Tree-sitter grammar and lint tooling for Fluent FTL";
  inputs = {
    nixpkgs.url = "https://flakehub.com/f/NixOS/nixpkgs/0.1"; # tracks nixpkgs unstable branch
    devshell.url = "github:numtide/devshell";
    devshell.inputs.nixpkgs.follows = "nixpkgs";
    devenv.url = "https://flakehub.com/f/ramblurr/nix-devenv/*";
    devenv.inputs.nixpkgs.follows = "nixpkgs";
  };
  outputs =
    inputs@{
      self,
      devenv,
      devshell,
      ...
    }:
    let
      ftlLintPackage =
        pkgs:
        pkgs.rustPlatform.buildRustPackage {
          pname = "ftl-lint";
          version = "0.0.1";
          src = ./.;
          cargoLock.lockFile = ./Cargo.lock;
          cargoBuildFlags = [
            "-p"
            "fluent-lint"
            "--bin"
            "ftl-lint"
          ];
          cargoTestFlags = [ "--workspace" ];
          meta = {
            description = "Linter for Fluent FTL";
            homepage = "https://github.com/outskirtslabs/fluent-tooling";
            license = pkgs.lib.licenses.mit;
            mainProgram = "ftl-lint";
          };
        };

      fluentGrammarPackage =
        pkgs:
        pkgs.tree-sitter.buildGrammar {
          language = "fluent";
          version = "0.0.1";
          src = ./.;
          postInstall = ''
            mkdir -p "$out/lib"
            ln -s ../parser \
              "$out/lib/libtree-sitter-fluent${pkgs.stdenv.hostPlatform.extensions.sharedLibrary}"
          '';
          meta = {
            description = "Tree-sitter grammar for Fluent FTL";
            homepage = "https://github.com/outskirtslabs/fluent-tooling";
            license = pkgs.lib.licenses.mit;
          };
        };

      emacsPackage =
        pkgs: (pkgs.emacsPackagesFor pkgs.emacs).emacsWithPackages (epkgs: [ epkgs.flycheck ]);
    in
    devenv.lib.mkFlake ./. {
      inherit inputs;
      withOverlays = [
        devshell.overlays.default
        devenv.overlays.default
      ];
      packages = {
        default = ftlLintPackage;
        ftl-lint = ftlLintPackage;
        tree-sitter-fluent = fluentGrammarPackage;
      };
      checks = {
        # This package already runs cargo test --workspace; reuse its build.
        rust = ftlLintPackage;
        clippy =
          pkgs:
          (ftlLintPackage pkgs).overrideAttrs (old: {
            pname = "fluent-clippy";
            nativeBuildInputs = old.nativeBuildInputs ++ [ pkgs.clippy ];
            buildPhase = ''
              runHook preBuild
              cargo clippy --offline --locked --workspace --all-targets -- -D warnings
              runHook postBuild
            '';
            doCheck = false;
            installPhase = "touch $out";
          });
        textmate =
          pkgs:
          pkgs.stdenvNoCC.mkDerivation (finalAttrs: {
            pname = "fluent-textmate-tests";
            version = "0.0.1";
            src = ./.;
            nativeBuildInputs = [
              pkgs.nodejs
              pkgs.pnpm
              pkgs.pnpmConfigHook
            ];
            pnpmDeps = pkgs.fetchPnpmDeps {
              inherit (finalAttrs) pname version src;
              fetcherVersion = 4;
              hash = "sha256-T4cwHF7MI9KlrFxcbYZfEtVYaTSjzZbYwAMbn71+RL4=";
            };
            dontBuild = true;
            doCheck = true;
            checkPhase = ''
              runHook preCheck
              pnpm run test:textmate
              runHook postCheck
            '';
            installPhase = "touch $out";
          });
        emacs = pkgs: ''
          export HOME="$TMPDIR"
          export FTL_LINT=${ftlLintPackage pkgs}/bin/ftl-lint
          # Subprocess tests also expect the grammar at this conventional path.
          mkdir -p target
          ln -s ${fluentGrammarPackage pkgs}/lib target/emacs-tree-sitter
          ${emacsPackage pkgs}/bin/emacs --batch -Q -L editors/emacs \
            --load editors/emacs/test/fluent-ts-mode-test.el \
            --load editors/emacs/test/fluent-ts-flymake-test.el \
            --load editors/emacs/test/flycheck-fluent-test.el \
            --funcall ert-run-tests-batch-and-exit
        '';
      };
      treefmtConfig.programs = {
        nixfmt.enable = true;
        rustfmt = {
          enable = true;
          edition = "2024";
        };
        prettier = {
          enable = true;
          # Match bb fmt:check without touching byte-sensitive fixture files.
          includes = [
            "grammar.js"
            "package.json"
            "tree-sitter.json"
            "textmate/*.json"
            "textmate/*.md"
            "test/textmate/*.mjs"
          ];
        };
      };
      devShell =
        pkgs:
        pkgs.devshell.mkShell {
          imports = [
            devenv.capsules.base
          ];
          # https://numtide.github.io/devshell
          commands = [
            { package = pkgs.babashka; }
            { package = pkgs.cargo; }
            { package = pkgs.clippy; }
            { package = pkgs.nodejs; }
            { package = pkgs.pnpm; }
            { package = pkgs.prettier; }
            { package = pkgs.rustfmt; }
            { package = pkgs.tree-sitter; }
          ];
          packages = [
            pkgs.clang
            (emacsPackage pkgs)
            pkgs.pkg-config
            pkgs.rustc
          ];
        };
    };
}
