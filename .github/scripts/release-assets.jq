# Normal releases and recovered drafts must attach the same files.
if .kind == "plugin" then
  . + {files: ("release-assets/*.zip\nrelease-assets/*.zip.sha1"
    + (if .pkg == "@plugins/grafana-echarts" and .id != "grafana-echarts-app"
       then "\nrelease-assets/*.spec.json" else "" end)), notes: ""}
else
  . + {files: "release-assets/files/*", notes: "release-assets/notes/release-notes.md"}
end
