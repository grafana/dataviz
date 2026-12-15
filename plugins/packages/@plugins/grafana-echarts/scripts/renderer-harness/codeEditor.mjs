// Stands in for `components/Monaco/CodeEditor` of `@grafana/ui`, so the test App has no Monaco.
// The cell inspector of TableNG shows a read-only value. https://github.com/grafana/dataviz/issues/831
import { createElement } from 'react';

export const CodeEditor = ({ value }) => createElement('pre', null, value);
