import { lowerPaint, toPercent } from './paint.mjs';
import { fieldKeys, presentationFor, validatorFor } from './options.mjs';

const guide = 'custom.thresholdsStyle.mode';
const hidden = 'custom.hideFrom';
const nativeFields = [
  ...fieldKeys.filter((key) => key !== 'domain' && key !== 'overrides'),
  'min',
  'max',
  'fieldMinMax',
];

function validate(fields, validator) {
  if (!validator(fields)) {
    const error = validator.errors[0];
    const key = error.params.additionalProperty ?? error.params.missingProperty;
    throw new TypeError(
      'Invalid spec' + error.instancePath.replaceAll('/', '.') + (key ? '.' + key : '') + ': ' + error.message
    );
  }
  return fields;
}

function invert(flags) {
  return Object.fromEntries(
    Object.entries(flags).map(([key, value]) => {
      if (typeof value !== 'boolean') {
        throw new TypeError('Expected boolean visibility');
      }
      return [key, !value];
    })
  );
}

function convertSteps(thresholds, convert) {
  if (thresholds.mode !== 'percentage' || !Array.isArray(thresholds.steps)) {
    return thresholds;
  }
  return {
    ...thresholds,
    steps: thresholds.steps.map((step) =>
      typeof step?.value === 'number' ? { ...step, value: convert(step.value) } : step
    ),
  };
}

function properties({ domain, thresholds, visibility, ...values }) {
  const entries = Object.entries(values);
  // Only write authored bounds. Omitted override properties inherit the defaults.
  if (domain) {
    const { infer, ...bounds } = domain;
    entries.push(...Object.entries(bounds));
    if (infer !== undefined) {
      entries.push(['fieldMinMax', infer === 'perField']);
    }
  }
  if (thresholds) {
    const { show, ...definition } = thresholds;
    if (definition.steps) {
      entries.push(['thresholds', convertSteps(definition, toPercent)]);
    }
    if (show !== undefined) {
      entries.push([guide, show]);
    }
  }
  if (visibility) {
    entries.push([hidden, invert(visibility)]);
  }
  return entries;
}

// Consume only field presentation from the resolver's private settings copy.
export function lowerPresentation(vizType, settings, options, custom) {
  const fields = {};
  for (const key of [...fieldKeys, 'fill', 'stroke']) {
    if (Object.hasOwn(settings, key)) {
      fields[key] = settings[key];
      delete settings[key];
    }
  }
  if (!Object.keys(fields).length) {
    return undefined;
  }
  const { overrides = [], fill, stroke, ...values } = validate(fields, presentationFor(vizType));
  lowerPaint(vizType, { fill, stroke }, options, custom);
  const defaults = {};
  for (const [key, value] of properties(values)) {
    if (key === guide) {
      defaults.custom = { thresholdsStyle: { mode: value } };
    } else {
      defaults[key] = value;
    }
  }
  const rules = [];
  for (const { field, fill, stroke, ...rule } of overrides) {
    const style = {};
    lowerPaint(vizType, { fill, stroke }, options, style, field);
    const pairs = properties(rule);
    for (const [key, value] of Object.entries(style)) {
      pairs.push(['custom.' + key, value]);
    }
    if (pairs.length) {
      rules.push({
        matcher: { id: 'byName', options: field },
        properties: pairs.map(([id, value]) => ({ id, value })),
      });
    }
  }
  return rules.length || Object.keys(defaults).length ? { defaults, overrides: rules } : undefined;
}

function only(value, keys) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  ) {
    throw new TypeError('Unsupported Grafana field configuration. Expected ' + keys.join(', '));
  }
}

function importFields(entries, override) {
  const result = {};
  const allowed = [...nativeFields];
  if (override) {
    allowed.push('displayName', hidden);
  }
  const seen = new Set();
  for (const [id, value] of entries) {
    if (seen.has(id) || (id !== guide && !allowed.includes(id))) {
      throw new TypeError('Unsupported or duplicate field property ' + id);
    }
    seen.add(id);
    if (id === 'min' || id === 'max') {
      result.domain ??= {};
      result.domain[id] = value;
    } else if (id === 'fieldMinMax') {
      if (typeof value !== 'boolean') {
        throw new TypeError('Expected boolean fieldMinMax');
      }
      result.domain ??= {};
      result.domain.infer = value ? 'perField' : 'shared';
    } else if (id === guide) {
      result.thresholds = { ...result.thresholds, show: value };
    } else if (id === 'thresholds') {
      only(value, ['mode', 'steps']);
      result.thresholds = { ...result.thresholds, ...convertSteps(value, (percent) => percent / 100) };
    } else if (id === hidden) {
      only(value, ['viz', 'legend', 'tooltip']);
      result.visibility = invert(value);
    } else {
      result[id] = value;
    }
  }
  return result;
}

/** Import only settings that the preview can represent without dropping data. */
export function fromGrafanaFieldConfig(config) {
  only(config, ['defaults', 'overrides']);
  const { defaults = {}, overrides = [] } = config;
  only(defaults, [...nativeFields, 'custom']);
  const { custom = {}, ...values } = defaults;
  only(custom, ['thresholdsStyle']);
  const entries = Object.entries(values);
  if (Object.hasOwn(custom, 'thresholdsStyle')) {
    only(custom.thresholdsStyle, ['mode']);
    entries.push([guide, custom.thresholdsStyle.mode]);
  }
  const result = importFields(entries, false);
  if (!Array.isArray(overrides)) {
    throw new TypeError('Expected an array of Grafana overrides');
  }
  if (overrides.length) {
    result.overrides = overrides.map((rule) => {
      only(rule, ['matcher', 'properties']);
      only(rule.matcher, ['id', 'options']);
      if (rule.matcher.id !== 'byName' || !Array.isArray(rule.properties)) {
        throw new TypeError('Expected a byName override with properties');
      }
      const pairs = rule.properties.map((property) => {
        only(property, ['id', 'value']);
        return [property.id, property.value];
      });
      return { field: rule.matcher.options, ...importFields(pairs, true) };
    });
  }
  return validate(result, validatorFor('Guides'));
}
