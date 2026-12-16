const mongoose = require('mongoose');
const { studentSchema, predictionSchema, userSchema } = require('./schemas');
const { getStatus, loadFallback, saveFallback } = require('../config/db');

// Compile Mongoose models
let MongooseStudent;
let MongoosePrediction;
let MongooseUser;

try {
  MongooseStudent = mongoose.model('Student', studentSchema);
} catch (e) {
  MongooseStudent = mongoose.models.Student;
}

try {
  MongoosePrediction = mongoose.model('Prediction', predictionSchema);
} catch (e) {
  MongoosePrediction = mongoose.models.Prediction;
}

try {
  MongooseUser = mongoose.model('User', userSchema);
} catch (e) {
  MongooseUser = mongoose.models.User;
}

// Fallback Document Model Generator
function createFallbackModel(collectionName, idField = '_id') {
  return {
    find: function (query = {}) {
      let sortKey = null;
      let sortDirection = 1;
      let skipCount = 0;
      let limitCount = null;

      const builder = {
        sort: function (sortObj) {
          if (sortObj && typeof sortObj === 'object') {
            sortKey = Object.keys(sortObj)[0];
            sortDirection = sortObj[sortKey];
          }
          return builder;
        },
        skip: function (n) {
          skipCount = Number(n) || 0;
          return builder;
        },
        limit: function (n) {
          limitCount = Number(n) || null;
          return builder;
        },
        exec: async function () {
          const data = loadFallback();
          let items = data[collectionName] || [];

          if (query && Object.keys(query).length > 0) {
            items = items.filter(item => {
              for (let key in query) {
                if (query[key] instanceof RegExp) {
                  if (!query[key].test(item[key])) return false;
                } else if (item[key] !== query[key]) {
                  return false;
                }
              }
              return true;
            });
          }

          if (sortKey) {
            items = [...items].sort((a, b) => {
              if (sortDirection === -1) return (b[sortKey] > a[sortKey] ? 1 : -1);
              return (a[sortKey] > b[sortKey] ? 1 : -1);
            });
          }

          const start = skipCount;
          const end = limitCount ? start + limitCount : undefined;
          return items.slice(start, end);
        },
        then: function (resolve, reject) {
          return builder.exec().then(resolve, reject);
        }
      };

      return builder;
    },

    findOne: async function (query) {
      const data = loadFallback();
      const items = data[collectionName] || [];
      return items.find(item => {
        for (let key in query) {
          if (item[key] !== query[key]) return false;
        }
        return true;
      }) || null;
    },

    findById: async function (id) {
      const data = loadFallback();
      const items = data[collectionName] || [];
      return items.find(item => item[idField] === id || item._id === id || item.student_id === id) || null;
    },

    countDocuments: async function (query = {}) {
      const data = loadFallback();
      let items = data[collectionName] || [];
      if (query && Object.keys(query).length > 0) {
        items = items.filter(item => {
          for (let key in query) {
            if (item[key] !== query[key]) return false;
          }
          return true;
        });
      }
      return items.length;
    },

    create: async function (doc) {
      const data = loadFallback();
      if (!data[collectionName]) data[collectionName] = [];
      const newDoc = {
        _id: 'fb_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        ...doc,
        createdAt: doc.createdAt || new Date()
      };
      data[collectionName].unshift(newDoc);
      saveFallback(data);
      return newDoc;
    },

    insertMany: async function (docs) {
      const data = loadFallback();
      if (!data[collectionName]) data[collectionName] = [];
      const newDocs = docs.map((d, i) => ({
        _id: 'fb_' + Date.now() + '_' + i,
        ...d,
        createdAt: d.createdAt || new Date()
      }));
      data[collectionName].push(...newDocs);
      saveFallback(data);
      return newDocs;
    },

    findByIdAndUpdate: async function (id, update) {
      const data = loadFallback();
      const items = data[collectionName] || [];
      const idx = items.findIndex(item => item[idField] === id || item._id === id || item.student_id === id);
      if (idx !== -1) {
        items[idx] = { ...items[idx], ...update, updatedAt: new Date() };
        saveFallback(data);
        return items[idx];
      }
      return null;
    },

    findByIdAndDelete: async function (id) {
      const data = loadFallback();
      let items = data[collectionName] || [];
      const idx = items.findIndex(item => item[idField] === id || item._id === id || item.student_id === id);
      if (idx !== -1) {
        const removed = items.splice(idx, 1)[0];
        saveFallback(data);
        return removed;
      }
      return null;
    },

    deleteMany: async function (query = {}) {
      const data = loadFallback();
      if (!query || Object.keys(query).length === 0) {
        data[collectionName] = [];
        saveFallback(data);
        return { deletedCount: 0 };
      }
      return { deletedCount: 0 };
    }
  };
}

const FallbackStudent = createFallbackModel('students', 'student_id');
const FallbackPrediction = createFallbackModel('predictions', 'prediction_id');
const FallbackUser = createFallbackModel('users', 'user_id');

// Dynamic Proxy that selects Mongoose if connected, else Fallback
const Student = new Proxy({}, {
  get: function (target, prop) {
    if (getStatus().isConnected && MongooseStudent) {
      return MongooseStudent[prop];
    }
    return FallbackStudent[prop];
  }
});

const Prediction = new Proxy({}, {
  get: function (target, prop) {
    if (getStatus().isConnected && MongoosePrediction) {
      return MongoosePrediction[prop];
    }
    return FallbackPrediction[prop];
  }
});

const User = new Proxy({}, {
  get: function (target, prop) {
    if (getStatus().isConnected && MongooseUser) {
      return MongooseUser[prop];
    }
    return FallbackUser[prop];
  }
});

module.exports = {
  Student,
  Prediction,
  User
};
