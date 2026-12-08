const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const { urlBase } = require('./config/urls');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'NutritionLite API',
      version: '1.0.0',
      description: 'API do NutritionLite: nutrição, TACO, fichas e assistente',
    },
    // Endereço vem de BASE_URL/APP_URL/PUBLIC_URL (src/config/urls.js); em desenvolvimento é o localhost.
    servers: [{ url: urlBase(), description: 'Servidor atual' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/routes/*.js'],
};

const specs = swaggerJsdoc(options);

module.exports = { swaggerUi, specs };
