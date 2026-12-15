import { type Adapter, type AdapterProps } from './adapter';

/**
 * Calls `render` of the adapter in a render of its own. Thus the error boundary above this component catches an
 * error of that call, as it catches an error of the panel (`state.6`).
 * https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary
 */
export const AdapterView = ({ adapter, ...props }: AdapterProps & { adapter: Adapter }) => adapter.render(props);
