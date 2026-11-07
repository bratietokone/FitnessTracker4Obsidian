'use strict';
const yaml=require('js-yaml');
module.exports={
  parseYaml:(text)=>yaml.load(text),
  stringifyYaml:(value)=>yaml.dump(value)
};
