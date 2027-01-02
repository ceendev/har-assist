cask "harcat" do
  arch arm: "arm64", intel: "x64"

  version "0.2.8"
  sha256 arm:   "a0bc93f3edec388ee5d9d9cd8123cd7ffd4cc1d24b14465a75f16352f850e237",
         intel: "81ccb02ff0484f7168cbbe1adde48e657d3882c261b50c734733a4a4d8c534f1"

  url "https://github.com/ceendev/harcat/releases/download/v#{version}/Harcat-#{version}-mac-#{arch}.dmg"
  name "Harcat"
  desc "Inspect HTTP Archive files and audit reports"
  homepage "https://github.com/ceendev/harcat"

  depends_on macos: :ventura

  app "Harcat.app"
end
