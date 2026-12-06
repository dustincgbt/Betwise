(function(scope){
  "use strict";
  const data = typeof module === "object" && module.exports
    ? Object.assign(Object.create(null),require("./team-data/pro.js"),require("./team-data/college-hoops.js"),
        require("./team-data/college-football.js"),require("./team-data/college-diamond.js"))
    : scope.BGTeamData || Object.create(null);
  function teams(league) {
    if(!Object.hasOwn(data,league))return [];
    return data[league].map(([id,displayName,abbreviation,color,alternateColor,custom])=>({
      id,displayName,abbreviation,color,alternateColor,customPalette:Boolean(custom)
    }));
  }
  const api={teams};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else scope.BGTeamDirectory=api;
})(globalThis);
