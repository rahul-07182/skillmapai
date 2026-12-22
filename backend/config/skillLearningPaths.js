const skillLearningPaths = {
  'Frontend Developer': {
    HTML: {
      aliases: ['HTML5'],
      prerequisites: [],
      resources: [{ title: 'MDN: HTML basics', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content' }],
    },
    CSS: {
      aliases: ['CSS3', 'Cascading Style Sheets'],
      prerequisites: ['HTML'],
      resources: [{ title: 'MDN: CSS styling basics', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics' }],
    },
    JavaScript: {
      aliases: ['JS', 'ECMAScript'],
      prerequisites: ['HTML'],
      resources: [{ title: 'MDN: JavaScript first steps', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting' }],
    },
    React: {
      aliases: ['React.js', 'ReactJS'],
      prerequisites: ['JavaScript'],
      resources: [{ title: 'React: Learn React', url: 'https://react.dev/learn' }],
    },
    Git: {
      prerequisites: [],
      resources: [{ title: 'Pro Git book', url: 'https://git-scm.com/book/en/v2' }],
    },
    'Responsive Design': {
      aliases: ['Responsive Web Design', 'Mobile-first Design'],
      prerequisites: ['CSS'],
      resources: [{ title: 'web.dev: Learn responsive design', url: 'https://web.dev/learn/design/' }],
    },
    Accessibility: {
      aliases: ['A11y', 'Web Accessibility'],
      prerequisites: ['HTML', 'CSS'],
      resources: [{ title: 'W3C: Accessibility fundamentals', url: 'https://www.w3.org/WAI/fundamentals/accessibility-intro/' }],
    },
  },
  'Backend Developer': {
    JavaScript: {
      aliases: ['JS', 'ECMAScript'],
      prerequisites: [],
      roadmapOrder: 0,
      resources: [{ title: 'MDN: JavaScript first steps', url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting' }],
    },
    Git: {
      prerequisites: [],
      roadmapOrder: 1,
      resources: [{ title: 'Pro Git book', url: 'https://git-scm.com/book/en/v2' }],
    },
    'Node.js': {
      aliases: ['Node', 'NodeJS'],
      prerequisites: ['JavaScript'],
      roadmapOrder: 2,
      resources: [{ title: 'Node.js: Learn', url: 'https://nodejs.org/en/learn' }],
    },
    'Express.js': {
      aliases: ['Express', 'ExpressJS'],
      prerequisites: ['Node.js'],
      roadmapOrder: 3,
      resources: [{ title: 'Express: Getting started', url: 'https://expressjs.com/en/starter/installing.html' }],
    },
    Databases: {
      prerequisites: [],
      roadmapOrder: 4,
      resources: [{ title: 'MongoDB: Get started', url: 'https://www.mongodb.com/docs/manual/tutorial/getting-started/' }],
    },
    'REST APIs': {
      aliases: ['REST API', 'RESTful APIs', 'RESTful API'],
      prerequisites: ['Express.js'],
      roadmapOrder: 5,
      resources: [{ title: 'MDN: HTTP request methods', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods' }],
    },
    Testing: {
      prerequisites: ['JavaScript', 'Express.js'],
      roadmapOrder: 6,
      resources: [{ title: 'Node.js: Test runner', url: 'https://nodejs.org/api/test.html' }],
    },
  },
  'Data Analyst': {
    Spreadsheets: {
      aliases: ['Excel', 'Microsoft Excel', 'Google Sheets', 'LibreOffice Calc'],
      prerequisites: [],
      resources: [{ title: 'Google Sheets training', url: 'https://support.google.com/a/users/answer/9282959' }],
    },
    SQL: {
      prerequisites: [],
      resources: [{ title: 'SQLBolt: Interactive SQL lessons', url: 'https://sqlbolt.com/' }],
    },
    Statistics: {
      aliases: ['Statistics and Probability'],
      prerequisites: [],
      resources: [{ title: 'Khan Academy: Statistics and probability', url: 'https://www.khanacademy.org/math/statistics-probability' }],
    },
    'Data Visualization': {
      aliases: ['Data Visualisation', 'Tableau', 'Power BI'],
      prerequisites: ['Statistics'],
      resources: [{ title: 'Tableau: Data visualization basics', url: 'https://www.tableau.com/learn/articles/data-visualization' }],
    },
    'Data Cleaning': {
      prerequisites: ['Spreadsheets'],
      resources: [{ title: 'Pandas: Working with missing data', url: 'https://pandas.pydata.org/docs/user_guide/missing_data.html' }],
    },
    Dashboards: {
      aliases: ['Dashboard Design', 'Power BI Dashboards', 'Tableau Dashboards'],
      prerequisites: ['SQL', 'Data Visualization'],
      resources: [{ title: 'Tableau: Dashboard best practices', url: 'https://www.tableau.com/learn/articles/dashboard-design' }],
    },
    Communication: {
      prerequisites: ['Statistics', 'Data Visualization'],
      resources: [{ title: 'Purdue OWL: Writing process', url: 'https://owl.purdue.edu/owl/general_writing/the_writing_process/index.html' }],
    },
  },
}

function getSkillLearningPath(role, skillName) {
  return skillLearningPaths[role]?.[skillName] || { prerequisites: [], resources: [] }
}

module.exports = { getSkillLearningPath, skillLearningPaths }
