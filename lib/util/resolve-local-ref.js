'use strict'

const { rawRequired } = require('../symbols')
const { xConsume } = require('../constants')

/**
 * Deep merge two objects, combining enum/const values instead of overwriting.
 * This fixes discriminatedUnion schemas where each variant has a single-value
 * const or enum for the discriminator property (e.g., from Zod's z.literal()).
 */
function deepMergeWithEnumConcat (target, source) {
  const result = { ...target }
  for (const key in source) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      if (result[key] && typeof result[key] === 'object' && !Array.isArray(result[key]) &&
          source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        result[key] = deepMergeWithEnumConcat(result[key], source[key])
      } else if (key === 'enum' && Array.isArray(result[key]) && Array.isArray(source[key])) {
        result[key] = [...new Set([...result[key], ...source[key]])]
      } else if (key === 'const') {
        // Merge const values into enum array (for discriminatedUnion with z.literal())
        if (result.const !== undefined) {
          result.enum = [...new Set([result.const, source[key]])]
          delete result.const
        } else if (Array.isArray(result.enum)) {
          result.enum = [...new Set([...result.enum, source[key]])]
        } else {
          result[key] = source[key]
        }
      } else {
        result[key] = source[key]
      }
    }
  }
  return result
}

function resolveLocalRef (jsonSchema, externalSchemas) {
  if (jsonSchema.type !== undefined && jsonSchema.properties !== undefined) {
    // for the shorthand querystring/params/headers declaration
    const propertiesMap = Object.keys(jsonSchema.properties).reduce((acc, headers) => {
      const rewriteProps = {}
      rewriteProps.required = (Array.isArray(jsonSchema.required) && jsonSchema.required.indexOf(headers) >= 0) || false
      // save raw required for next restore in the content/<media-type>
      if (jsonSchema.properties[headers][xConsume]) {
        rewriteProps[rawRequired] = jsonSchema.properties[headers].required
      }
      const newProps = Object.assign({}, jsonSchema.properties[headers], rewriteProps)

      return Object.assign({}, acc, { [headers]: newProps })
    }, {})

    return propertiesMap
  }

  // for oneOf, anyOf, allOf support in querystring/params/headers
  if (jsonSchema.oneOf || jsonSchema.anyOf || jsonSchema.allOf) {
    const schemas = jsonSchema.oneOf || jsonSchema.anyOf || jsonSchema.allOf
    return schemas.reduce((acc, schema) => deepMergeWithEnumConcat(acc, resolveLocalRef(schema, externalSchemas)), {})
  }

  // $ref is in the format: #/definitions/<resolved definition>/<optional fragment>
  if (jsonSchema.$ref) {
    const localRef = jsonSchema.$ref.split('/', 3)[2]
    if (externalSchemas[localRef]) return resolveLocalRef(externalSchemas[localRef], externalSchemas)
    // $ref is in the format: #/components/schemas/<resolved definition>
    return resolveLocalRef(externalSchemas[jsonSchema.$ref.split('/', 4)[3]], externalSchemas)
  }
  return jsonSchema
}

module.exports = {
  resolveLocalRef
}
